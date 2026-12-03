import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import CryptoJS from "crypto-js";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { load } from "cheerio";
import { BlogPost, Feed, User } from "../models/index.js";
import { repairLegacyBlogSlugs } from "../utils/blogPublishing.js";

test("article publishing preserves URLs, updates SEO, and authenticates admin replies", async () => {
  process.chdir(fileURLToPath(new URL("../../", import.meta.url)));
  const port = Number(process.env.TEST_MONGODB_PORT ?? 27017);
  assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
  process.env.MONGO_URI = `mongodb://127.0.0.1:${port}/publishing_test_${randomBytes(6).toString("hex")}`;
  process.env.NODE_ENV = "production";
  process.env.JWT_SECRET = "local-publishing-test";
  process.env.ENCRYPTION_KEY = "local-publishing-test";
  process.env.GOOGLE_CLIENT_ID = "local-publishing-test";
  process.env.GOOGLE_CLIENT_SECRET = "local-publishing-test";
  const { default: app } = await import("../server.js");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const site = "https://www.sujan1919.com.np";
  async function request(path, body, token, method = "POST") {
    const response = await fetch(origin + "/api" + path, {
      method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    const payload = await response.json();
    const data = payload.encryptedData
      ? JSON.parse(CryptoJS.AES.decrypt(payload.encryptedData, process.env.ENCRYPTION_KEY).toString(CryptoJS.enc.Utf8))
      : payload;
    return { status: response.status, data };
  }
  try {
    await Promise.all([BlogPost.init(), Feed.init(), User.init()]);
    const admin = await User.create({ name: "Sujan Gautam", email: "admin@example.test", role: "admin", avatar: "https://media.example.com/admin.jpg" });
    const member = await User.create({ name: "Member", email: "member@example.test", role: "member" });
    const token = jwt.sign({ id: admin.id, role: admin.role }, process.env.JWT_SECRET);
    const memberToken = jwt.sign({ id: member.id, role: member.role }, process.env.JWT_SECRET);
    const legacy = await BlogPost.create({ title: "Original article", slug: "draft-12345", status: "Published", content: "Public article text", createdAt: new Date("2025-01-01T00:00:00Z") });
    await repairLegacyBlogSlugs(BlogPost);
    await repairLegacyBlogSlugs(BlogPost);
    assert.equal((await BlogPost.findById(legacy.id)).slug, "original-article");
    assert.equal((await BlogPost.findById(legacy.id)).publishedAt.toISOString(), "2025-01-01T00:00:00.000Z");
    const old = await fetch(origin + "/blog/draft-12345", { redirect: "manual" });
    assert.equal(old.status, 301);
    assert.equal(old.headers.get("location"), "/blog/original-article");

    const comment = await request(`/feed/posts/${legacy.id}/comment`, { text: "Visitor question", author: "Fake admin", isAdmin: true, votersId: "visitor-1" });
    assert.equal(comment.status, 200);
    const parent = comment.data.comments[0];
    assert.equal(parent.isAdmin, false);
    assert.equal(parent.author, "Anonymous");
    const replyBody = { text: "Admin answer", parentId: parent.id, author: "Fake name" };
    assert.equal((await request(`/feed/posts/${legacy.id}/comment`, replyBody)).status, 403);
    assert.equal((await request(`/feed/posts/${legacy.id}/comment`, replyBody, memberToken)).status, 403);
    const replied = await request(`/feed/posts/${legacy.id}/comment`, replyBody, token);
    assert.equal(replied.status, 200);
    assert.equal(replied.data.comments[1].author, admin.name);
    assert.equal(replied.data.comments[1].isAdmin, true);
    assert.equal(replied.data.comments[1].parentId, parent.id);
    assert.equal(replied.data.comments[1].avatar, admin.avatar);

    const changes = { title: "A renamed article", slug: "original-article", comments: [], views: 0, content: '<p>Updated text</p><img src="https://media.example.com/new.jpg">', videoUrl: "https://res.cloudinary.com/test/video/upload/v1/new.mp4" };
    const updated = await request(`/collection/blog_posts/${legacy.id}`, changes, token, "PUT");
    assert.equal(updated.status, 200);
    assert.equal(updated.data.slug, "a-renamed-article");
    assert.equal(updated.data.comments.length, 2);
    assert.ok(updated.data.slugHistory.includes("draft-12345"));
    assert.ok(updated.data.slugHistory.includes("original-article"));
    for (const slug of ["draft-12345", "original-article"]) {
      const redirect = await fetch(origin + "/blog/" + slug, { redirect: "manual" });
      assert.equal(redirect.status, 301);
      assert.equal(redirect.headers.get("location"), "/blog/a-renamed-article");
    }
    const html = load(await (await fetch(origin + "/blog/a-renamed-article")).text());
    assert.equal(html('link[rel="canonical"]').attr("href"), site + "/blog/a-renamed-article");
    assert.match(html('nav[aria-label="Breadcrumb"]').text(), /A renamed article/);
    const graph = JSON.parse(html('script[type="application/ld+json"]').first().text())["@graph"];
    assert.equal(graph.find((item) => item["@type"] === "BreadcrumbList").itemListElement[2].name, "A renamed article");
    let sitemap = await (await fetch(origin + "/sitemap.xml")).text();
    assert.ok(sitemap.includes("/blog/a-renamed-article</loc>"));
    assert.ok(sitemap.includes("new.jpg"));
    assert.ok(sitemap.includes("new.mp4"));
    assert.ok(sitemap.includes(`/videos/article/${legacy.id}/`));
    assert.ok(!sitemap.includes("draft-12345"));
    const simultaneous = await Promise.all([1, 2].map(() => request("/collection/blog_posts", { title: "Same title", status: "Published", slug: "same-title" }, token)));
    assert.ok(simultaneous.every((result) => result.status === 201));
    assert.equal(new Set(simultaneous.map((result) => result.data.slug)).size, 2);
    const reserved = await request("/collection/blog_posts", { title: "Another", slug: "original-article" }, token);
    assert.equal(reserved.status, 201);
    assert.notEqual(reserved.data.slug, "original-article");
    await request(`/collection/blog_posts/${legacy.id}`, { membersOnly: true }, token, "PUT");
    sitemap = await (await fetch(origin + "/sitemap.xml")).text();
    assert.ok(!sitemap.includes("/blog/a-renamed-article"));
    assert.ok(!sitemap.includes(`/videos/article/${legacy.id}/`));
    const hidden = await fetch(origin + "/blog/a-renamed-article");
    assert.match(hidden.headers.get("x-robots-tag"), /noindex/);

    const feed = await Feed.create({ published: true, content: "Feed item" });
    const feedComment = await request(`/feed/posts/${feed.id}/comment`, { text: "Feed question" });
    const feedReply = await request(`/feed/posts/${feed.id}/comment`, { text: "Feed answer", parentId: feedComment.data.comments[0].id }, token);
    assert.equal(feedReply.data.comments[1].author, admin.name);
    assert.equal(feedReply.data.comments[1].isAdmin, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
