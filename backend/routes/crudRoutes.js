import express from "express";
import axios from "axios";
import * as Models from "../models/index.js";
import { parser } from "../config/cloudinary.js";
import { v2 as cloudinary } from "cloudinary";
import jwt from "jsonwebtoken";
import { visiblePost } from "../utils/postVisibility.js";
import { saveBlogPost } from "../utils/blogPublishing.js";

const router = express.Router();

// ── Debug Logger ──
router.use((req, res, next) => {
  console.log(`FEED_ROUTER_LOG: ${req.method} ${req.url}`);
  next();
});

const BANNED_IPS = new Map();
const GLOBAL_RATE_LIMITER = new Map(); // ip -> { count, lastReset }

function checkBan(req, res, next) {
  const ip = req.ip || req.connection.remoteAddress || "unknown";
  
  // 1. Check if explicitly banned
  if (BANNED_IPS.has(ip) && BANNED_IPS.get(ip) > Date.now()) {
    const minsLeft = Math.ceil((BANNED_IPS.get(ip) - Date.now()) / 60000);
    return res.status(403).json({ error: `Oops! 🙈 You are interacting a bit too fast. Try again in ${minsLeft} minutes! ✨` });
  }
  
  // 2. Clear expired bans
  if (BANNED_IPS.has(ip) && BANNED_IPS.get(ip) <= Date.now()) BANNED_IPS.delete(ip);

  // 3. Global Request Limiting
  const now = Date.now();
  const limiter = GLOBAL_RATE_LIMITER.get(ip) || { count: 0, lastReset: now };
  
  if (now - limiter.lastReset > 10000) { // Reset every 10s
    limiter.count = 1;
    limiter.lastReset = now;
  } else {
    limiter.count += 1;
  }
  
  GLOBAL_RATE_LIMITER.set(ip, limiter);

  if (limiter.count > 15) { // Slightly more lenient
    BANNED_IPS.set(ip, now + 15 * 60 * 1000); // 15 min ban
    return res.status(403).json({ error: "Woah! 🐾 You're moving way too fast! Take a deep breath and come back in 15 minutes. ✨" });
  }

  next();
}

async function postAccess(req, res, next) {
  res.set("Cache-Control", "private, no-store");
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (token && process.env.JWT_SECRET) {
    try {
      const claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
      if (claims.id && ["member", "admin"].includes(claims.role)) {
        const user = await Models.User.findById(claims.id).select("role status name avatar");
        if (user?.role === claims.role && user.status !== "inactive") {
          req.postRole = user.role;
          req.postUser = user;
        }
      }
    } catch {
      // Invalid or expired tokens get the same response as signed-out visitors.
    }
  }
  next();
}

const requirePostAdmin = (req, res, next) => {
  if (req.postRole !== "admin") return res.status(403).json({ error: "Admin access required" });
  next();
};

const versionKeys = new Set(["home", "about", "feed", "portfolio", "contact", "feedPost", "blog", "blogPost", "story", "navigation"]);
const pageVersionsId = "public-layouts";
const hostingEnvironment = process.env.VERCEL_ENV || process.env.NODE_ENV;
const defaultPageVersion = hostingEnvironment === "production" ? "v2" : "v1";
const readVersions = (settings) => Object.fromEntries([...versionKeys].map((key) => [key, settings?.versions?.get(key) ?? defaultPageVersion]));

router.get("/page-versions", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const settings = await Models.PageVersions.findById(pageVersionsId);
    res.type("json").send(JSON.stringify(readVersions(settings)));
  } catch {
    res.status(503).json({ error: "Page versions unavailable" });
  }
});

router.put("/page-versions", postAccess, requirePostAdmin, async (req, res) => {
  const entries = Object.entries(req.body ?? {});
  if (!entries.length || entries.some(([key, value]) => !versionKeys.has(key) || !["v1", "v2"].includes(value))) {
    return res.status(400).json({ error: "Invalid page versions" });
  }
  try {
    const updates = Object.fromEntries(entries.map(([key, value]) => [`versions.${key}`, value]));
    const settings = await Models.PageVersions.findByIdAndUpdate(pageVersionsId, { $set: updates }, { new: true, upsert: true, runValidators: true });
    res.json(readVersions(settings));
  } catch {
    res.status(503).json({ error: "Could not save page versions" });
  }
});

router.use(["/collection/visitors", "/analytics/insights"], postAccess, requirePostAdmin);

const mayReadPost = (post, req) => !post.membersOnly || Boolean(req.postRole);
const postUpdateFilter = (id, req, Model) => ({
  _id: id,
  ...(req.postRole !== "admin" ? publishedPosts(Model) : {}),
  ...(req.postRole ? {} : { membersOnly: { $ne: true } }),
});

const publishedPosts = (Model) => Model === Models.BlogPost ? { status: "Published" } : { published: true };

// ═══════════════════════════════════════════════════
// FEED — Dedicated interaction routes
// ═══════════════════════════════════════════════════

// GET published posts
router.get("/feed/posts", postAccess, async (req, res) => {
  try {
    const posts = await Models.Feed.find({ published: true })
      .sort({ pinned: -1, createdAt: -1 });
    res.json(posts.map((post) => visiblePost(post, Boolean(req.postRole))));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST vote on a poll option
router.post("/feed/posts/:id/poll/vote", postAccess, async (req, res) => {
  try {
    console.log(`POLL_VOTE_PROCESS: ID=${req.params.id}`);
    const post = await Models.Feed.findById(req.params.id);
    if (!post || post.type !== "poll") {
      return res.status(404).json({ error: "Poll post not found" });
    }
    
    if (!mayReadPost(post, req)) return res.status(403).json({ error: "Log in to vote" });
    const ip = req.ip || req.connection.remoteAddress || "unknown";
    const { optionId, voterId } = req.body;
    if (typeof voterId !== "string" || !voterId) return res.status(400).json({ error: "Missing voter ID" });

    const alreadyVotedByIP = post.pollOptions.some(o => o.voters.includes(ip));
    const alreadyVotedBySession = post.pollOptions.some(o => o.voters.includes(voterId));
    
    if (alreadyVotedByIP || alreadyVotedBySession) {
      return res.status(403).json({ error: "Voice already counted! 🗳️✨" });
    }

    const option = post.pollOptions.id(optionId);
    if (!option) return res.status(404).json({ error: "Option not found" });
    
    const voters = ip === "unknown" ? [voterId] : [voterId, ip];
    const updated = await Models.Feed.findOneAndUpdate(
      {
        ...postUpdateFilter(post.id, req, Models.Feed),
        pollOptions: { $elemMatch: { _id: option.id } },
        $nor: [{ "pollOptions.voters": { $in: voters } }],
      },
      { $inc: { "pollOptions.$.votes": 1 }, $push: { "pollOptions.$.voters": { $each: voters } } },
      { new: true }
    );
    if (!updated) return res.status(403).json({ error: "Vote unavailable" });
    res.json(visiblePost(updated, Boolean(req.postRole)));
  } catch (err) { 
    console.error(`POLL_VOTE_CRASH:`, err);
    res.status(500).json({ error: err.message }); 
  }
});

// POST react to a post
router.post("/feed/posts/:id/react", postAccess, checkBan, async (req, res) => {
  try {
    const ip = req.ip || req.connection.remoteAddress || "unknown";
    const { id } = req.params;
    const { type } = req.body;

    // Allowed reactions (union of Feed and BlogPost allowed types)
    const allowed = ["heart", "fire", "like", "wow", "sad", "insightful"];
    if (!allowed.includes(type)) return res.status(400).json({ error: "Invalid reaction" });

    // Try finding in Feed first
    let postObj = await Models.Feed.findById(id);
    let Model = Models.Feed;

    if (!postObj) {
      // Try finding in BlogPost
      postObj = await Models.BlogPost.findById(id);
      Model = Models.BlogPost;
    }

    if (!postObj) return res.status(404).json({ error: "Post not found" });
    if (!mayReadPost(postObj, req)) return res.status(403).json({ error: "Log in to react" });
    if (postObj.reactedIPs?.includes(ip)) return res.status(403).json({ error: "Already reacted! ✨" });

    const inc = {};
    inc[`reactions.${type}`] = 1;
    
    const updated = await Model.findOneAndUpdate(postUpdateFilter(id, req, Model), {
      $inc: inc,
      $push: { reactedIPs: ip } 
    }, { new: true });
    
    if (!updated) return res.status(403).json({ error: "Log in to react" });
    res.json(visiblePost(updated, Boolean(req.postRole)));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Other feed routes (comment, view, share) follow...
router.post("/feed/posts/:id/comment", postAccess, checkBan, async (req, res) => {
  try {
    const ip = req.ip || req.connection.remoteAddress || "unknown";
    const { id } = req.params;
    const { votersId, parentId } = req.body;
    if (parentId && (typeof parentId !== "string" || !/^[a-f0-9]{24}$/i.test(parentId))) return res.status(400).json({ error: "Invalid comment" });
    const text = typeof req.body.text === "string" ? req.body.text.trim() : "";
    if (!text || text.length > 5000) return res.status(400).json({ error: "Enter a comment of up to 5000 characters" });
    if (parentId && req.postRole !== "admin") return res.status(403).json({ error: "Admin access required to reply" });

    // Try Feed collection
    let postObj = await Models.Feed.findById(id);
    let Model = Models.Feed;

    if (!postObj) {
      // Try BlogPost collection
      postObj = await Models.BlogPost.findById(id);
      Model = Models.BlogPost;
    }

    if (!postObj) return res.status(404).json({ error: "Post not found" });
    if (!mayReadPost(postObj, req)) return res.status(403).json({ error: "Log in to comment" });
    const parent = parentId ? postObj.comments.id(parentId) : null;
    if (parentId && !parent) return res.status(404).json({ error: "Comment not found" });
    const threadId = parent?.parentId || parent?._id;
    const isAdmin = req.postRole === "admin";
    const filter = postUpdateFilter(id, req, Model);
    if (threadId) filter["comments._id"] = threadId;
    const updated = await Model.findOneAndUpdate(
      filter,
      { $push: { comments: {
        text, author: isAdmin ? req.postUser.name || "Admin" : "Anonymous",
        avatar: isAdmin ? req.postUser.avatar : undefined,
        isAdmin, authorId: isAdmin ? req.postUser._id : undefined,
        parentId: threadId, ip, votersId: isAdmin ? String(req.postUser._id) : typeof votersId === "string" ? votersId : "unknown", createdAt: new Date(),
      } }, $inc: { __v: 1 } },
      { new: true }
    );
    if (!updated) return res.status(403).json({ error: "Log in to comment" });
    res.json(visiblePost(updated, Boolean(req.postRole)));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post("/feed/posts/:id/view", async (req, res) => {
  try {
    const { id } = req.params;
    // Try Feed collection
    let post = await Models.Feed.findByIdAndUpdate(id, { $inc: { views: 1 } }, { new: true });
    if (!post) {
      // Try BlogPost collection
      post = await Models.BlogPost.findByIdAndUpdate(id, { $inc: { views: 1 } }, { new: true });
    }
    if (!post) return res.status(404).json({ error: "Post not found" });
    res.json({ views: post.views });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post("/feed/posts/:id/share", async (req, res) => {
  try {
    const { id } = req.params;
    // Try Feed collection
    let post = await Models.Feed.findByIdAndUpdate(id, { $inc: { shares: 1 } }, { new: true });
    if (!post) {
      // Try BlogPost collection
      post = await Models.BlogPost.findByIdAndUpdate(id, { $inc: { shares: 1 } }, { new: true });
    }
    if (!post) return res.status(404).json({ error: "Post not found" });
    res.json({ shares: post.shares });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get("/collection/stories/secure-media", async (req, res) => {
  const { url, token } = req.query;
  if (!url) return res.status(400).json({ error: "Missing url" });
  if (!token) return res.status(401).json({ error: "Missing token" });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded || !decoded.id) return res.status(401).json({ error: "Invalid token" });

    const urlObj = new URL(url);
    const pathParts = urlObj.pathname.split('/');
    const folderIndex = pathParts.findIndex(p => p === 'exact-echo');
    if (folderIndex === -1) {
       return res.redirect(url);
    }
    
    // Parse Cloudinary URL accurately
    // Format: https://res.cloudinary.com/<cloud>/<resource_type>/<delivery_type>/v<version>/<public_id>
    const resourceType = pathParts[2] || "image"; 
    const deliveryType = pathParts[3] || "upload"; 
    const publicIdWithExt = pathParts.slice(folderIndex).join('/');
    
    const signedUrl = cloudinary.utils.url(publicIdWithExt, {
       resource_type: resourceType,
       type: deliveryType,
       sign_url: true,
       secure: true
    });
    
    res.redirect(signedUrl);
  } catch (err) {
    res.status(401).json({ error: "Authentication failed" });
  }
});

router.post("/upload", (req, res) => {
  parser.single("file")(req, res, (err) => {
    if (err) {
      console.error("Multer error:", err);
      return res.status(500).json({ error: err.message || err.toString() });
    }
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });
    res.json({ url: req.file.path });
  });
});

// Cloudinary Signature for Direct Frontend Uploads (Chunked)
router.get("/upload/sign", (req, res) => {
  try {
    const timestamp = Math.round(new Date().getTime() / 1000);
    const params = {
      timestamp: timestamp,
      folder: "exact-echo",
    };
    
    if (process.env.CLOUDINARY_UPLOAD_PRESET) {
      params.upload_preset = process.env.CLOUDINARY_UPLOAD_PRESET;
    }

    const signature = cloudinary.utils.api_sign_request(
      params,
      process.env.CLOUDINARY_API_SECRET
    );

    res.json({
      signature,
      timestamp,
      api_key: process.env.CLOUDINARY_API_KEY,
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      folder: "exact-echo",
      upload_preset: params.upload_preset || ""
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post("/cv/upload", (req, res) => {
  // Use a custom parser call for CV to allow PDFs as raw files if needed
  parser.single("file")(req, res, async (err) => {
    if (err) {
      console.error("Multer error:", err);
      return res.status(500).json({ error: err.message || err.toString() });
    }
    if (!req.file) return res.status(400).json({ error: "No CV uploaded" });
    
    try {
      const url = req.file.path;
      // Ensure we are storing the full secure Cloudinary URL
      const secureUrl = url.replace("http://", "https://");
      // Update or create About singleton with cvUrl
      let about = await Models.About.findOne({});
      if (about) {
        about = await Models.About.findOneAndUpdate({}, { cvUrl: secureUrl }, { new: true });
      } else {
        about = await Models.About.create({ cvUrl: secureUrl, name: "Sujan Shrestha" });
      }
      res.json({ url: about.cvUrl, about });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });
});


const collectionMap = {
  users: Models.User,
  portfolio: Models.Portfolio,
  education: Models.Education,
  feed: Models.Feed,
  sliders: Models.Slider,
  services: Models.Service,
  videos: Models.Video,
  funwork: Models.FunWork,
  stories: Models.Story,
  popups: Models.Popup,
  ads: Models.Ad,
  contacts: Models.ContactMessage,
  visitors: Models.VisitorRecord,
  apps: Models.AppModel,
  customers: Models.Customer,
  whatsnew: Models.WhatsNew,
  music: Models.Music,
  updates: Models.Update,
  skills: Models.Skill,
  courtesy: Models.Courtesy,
  blog_posts: Models.BlogPost,
  blog_categories: Models.BlogCategory,
  blog_tags: Models.BlogTag,
  blog_ideas: Models.BlogIdea
};

const protectedCollections = new Set(["feed", "blog_posts", "users"]);
router.use("/collection/:name", (req, res, next) => {
  if (req.params.name === "stories" && ["GET", "HEAD"].includes(req.method)) return postAccess(req, res, next);
  if (!protectedCollections.has(req.params.name)) return next();
  const adminOnly = (req.method !== "GET" && req.method !== "HEAD") || req.params.name === "users";
  postAccess(req, res, () => adminOnly ? requirePostAdmin(req, res, next) : next());
});

function visibleStory(story, req) {
  return story.isMembersOnly && !req.postRole
    ? { id: story.id, active: story.active, type: story.type, createdAt: story.createdAt, isMembersOnly: true }
    : story;
}

// Generic CRUD endpoints
router.get("/collection/:name", async (req, res) => {
  const Model = collectionMap[req.params.name];
  if (!Model) return res.status(404).json({ error: "Collection not found" });
  try {
    const isPostCollection = Model === Models.Feed || Model === Models.BlogPost;
    const query = req.postRole === "admin" ? {} : isPostCollection ? publishedPosts(Model) : Model === Models.Story ? { active: true } : {};
    const data = await Model.find(query);
    res.json(isPostCollection ? data.map((post) => visiblePost(post, Boolean(req.postRole))) : Model === Models.Story ? data.map((story) => visibleStory(story, req)) : data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get("/collection/:name/:id", async (req, res) => {
  const Model = collectionMap[req.params.name];
  if (!Model) return res.status(404).json({ error: "Collection not found" });
  try {
    const isPostCollection = Model === Models.Feed || Model === Models.BlogPost;
    const query = req.postRole === "admin" ? {} : isPostCollection ? publishedPosts(Model) : Model === Models.Story ? { active: true } : {};
    const data = await Model.findOne({ _id: req.params.id, ...query });
    if (!data) return res.status(404).json({ error: "Not found" });
    res.json(isPostCollection ? visiblePost(data, Boolean(req.postRole)) : Model === Models.Story ? visibleStory(data, req) : data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post("/collection/:name", async (req, res) => {
  const Model = collectionMap[req.params.name];
  if (!Model) return res.status(404).json({ error: "Collection not found" });
  try {
    // Frontend passes { id: generateId(), ... } but Mongoose uses _id.
    // We will just store it without the frontend ID and let mongoose generate _id, 
    // and map it to id. So delete frontend's id if exists to avoid conflicts.
    const body = { ...req.body };
    delete body.id;
    if (Model === Models.Feed || Model === Models.Story) body.updatedAt = new Date();

    const data = Model === Models.BlogPost
      ? await saveBlogPost(new Model(), body)
      : await Model.create(body);
    res.status(201).json(data);
  } catch (error) {
    const conflict = Model === Models.BlogPost && error.code === 11000;
    res.status(conflict ? 409 : 500).json({ error: conflict ? "This article URL is already in use" : error.message });
  }
});

router.put("/collection/:name/:id", async (req, res) => {
  const Model = collectionMap[req.params.name];
  if (!Model) return res.status(404).json({ error: "Collection not found" });
  try {
    const body = { ...req.body };
    delete body.id; // avoid overwriting _id
    if (Model === Models.Feed || Model === Models.Story) body.updatedAt = new Date();

    let data;
    if (Model === Models.BlogPost) {
      const post = await Model.findById(req.params.id);
      if (!post) return res.status(404).json({ error: "Article not found" });
      data = await saveBlogPost(post, body);
    } else {
      data = await Model.findByIdAndUpdate(req.params.id, body, { new: true });
    }
    res.json(data);
  } catch (error) {
    const conflict = Model === Models.BlogPost && (error.code === 11000 || error.name === "VersionError");
    res.status(conflict ? 409 : 500).json({ error: conflict ? "The article changed while saving. Reload it and try again." : error.message });
  }
});

router.delete("/collection/:name/:id", async (req, res) => {
  const Model = collectionMap[req.params.name];
  if (!Model) return res.status(404).json({ error: "Collection not found" });
  try {
    await Model.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete("/collection/:name", async (req, res) => {
  const Model = collectionMap[req.params.name];
  if (!Model) return res.status(404).json({ error: "Collection not found" });
  try {
    await Model.deleteMany({});
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Dynamic Image Redirect for Social Media SEO
router.get("/seo/og-image", async (req, res) => {
  const page = req.query.page;
  const ogImages = {
    home: "https://res.cloudinary.com/dspj4fc14/image/upload/v1782236920/exact-echo/og/og_home.jpg",
    about: "https://res.cloudinary.com/dspj4fc14/image/upload/v1782236703/exact-echo/og/og_about.jpg",
    portfolio: "https://res.cloudinary.com/dspj4fc14/image/upload/v1782236705/exact-echo/og/og_portfolio.jpg",
    feed: "https://res.cloudinary.com/dspj4fc14/image/upload/v1782236706/exact-echo/og/og_feed.jpg",
    contact: "https://res.cloudinary.com/dspj4fc14/image/upload/v1782236926/exact-echo/og/og_contact.jpg"
  };

  try {
    if (page && ogImages[page]) {
      return res.redirect(302, ogImages[page]);
    }
    const settings = await Models.Settings.findOne({});
    const image = settings?.ogImage || ogImages.home;
    res.redirect(302, image);
  } catch (error) {
    res.redirect(302, ogImages.home);
  }
});

// Singletons: About and Settings
router.get("/singleton/:name", async (req, res) => {
  const isAbout = req.params.name === "about";
  const Model = isAbout ? Models.About : Models.Settings;
  try {
    let data = await Model.findOne({});
    if (!data) {
      if (isAbout) {
        data = await Model.create({});
      } else {
        data = await Model.create({ siteName: "Sujan 1919" });
      }
    }
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Custom Visitor Tracking Route
router.get("/visitors/count", async (req, res) => {
  try {
    const count = await Models.VisitorRecord.countDocuments({});
    res.json({ count: 56170 + count });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

async function resolveVisitorLocation(ip, provided) {
  // Location is already resolved by the frontend browser (real visitor IP)
  // If not provided, attempt backend fallback
  let location = provided?.city ? provided : {};

  if (!location.city) {
    // Backend fallback for bots/crawlers — uses ip-api.com (free, no key, richest fields)
    try {
      const geo = await axios.get(`http://ip-api.com/json/${ip}?fields=status,country,countryCode,region,regionName,city,district,zip,lat,lon,timezone,isp,org,as,query`, { timeout: 6000 });
      if (geo.data?.status === "success") {
        location = {
          ip:          geo.data.query,
          city:        geo.data.city,
          district:    geo.data.district,
          region:      geo.data.regionName,
          regionCode:  geo.data.region,
          country:     geo.data.country,
          countryCode: geo.data.countryCode,
          postcode:    geo.data.zip,
          lat:         geo.data.lat,
          lon:         geo.data.lon,
          timezone:    geo.data.timezone,
          isp:         geo.data.isp,
          org:         geo.data.org,
          as:          geo.data.as,
          source:      "ip-api-server"
        };
      }
    } catch (e) { console.error("Geo fallback failed:", e.message); }
  }

  return location;
}

const boundedText = (value, limit) => typeof value === "string" ? value.slice(0, limit) : "";
const metric = (value, max) => Number.isFinite(value) ? Math.max(0, Math.min(max, Math.round(value))) : 0;
const contentTypes = new Set(["post", "article", "story", "project"]);
const eventDate = (value, fallback) => {
  const time = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(time) && time <= Date.now() + 300000 ? new Date(time) : fallback;
};
const viewIdPattern = /^[a-f0-9-]{20,64}$/i;

function trackingActivity(value, page, timestamp) {
  if (typeof value?.eventID !== "string" || !viewIdPattern.test(value.eventID)) return null;
  const activity = {
    eventID: value.eventID,
    type: boundedText(value.type, 50),
    target: boundedText(value.target, 300),
    details: boundedText(value.details, 500),
    path: boundedText(value.path, 500) || page,
    timestamp: eventDate(value.timestamp, timestamp),
  };
  if (value.type === "content_view") {
    if (!contentTypes.has(value.contentType) || !boundedText(value.contentId, 128)) return null;
    activity.contentType = value.contentType;
    activity.contentId = boundedText(value.contentId, 128);
    activity.contentTitle = boundedText(value.contentTitle, 300);
    const published = eventDate(value.contentPublishedAt);
    if (published) activity.contentPublishedAt = published;
  }
  return activity;
}

async function savePageView(req, res, ip) {
  const { body } = req;
  if (typeof body.pageViewID !== "string" || !/^[a-f0-9]{24}$/i.test(body.pageViewID) || !boundedText(body.sessionID, 100)) {
    return res.status(400).json({ error: "Invalid page view" });
  }
  const page = boundedText(body.page, 500) || "/";
  const timestamp = eventDate(body.visitedAt, new Date());
  const activities = Array.isArray(body.activities)
    ? body.activities.slice(0, 40).map((event) => trackingActivity(event, page, timestamp)).filter(Boolean)
    : [];
  const filter = { _id: body.pageViewID, sessionID: boundedText(body.sessionID, 100) };
  const update = {
    $setOnInsert: {
      ip, page, timestamp, pageViewID: body.pageViewID, receivedAt: new Date(),
      pageUrl: boundedText(body.pageUrl, 500) || page,
      entryPage: boundedText(body.entryPage, 500) || page,
      device: boundedText(body.device, 50),
      browser: boundedText(body.browser, 50),
      os: boundedText(body.os, 50),
      userAgent: boundedText(req.headers["user-agent"], 500),
      referrer: boundedText(body.referrer, 500),
      utm: {
        source: boundedText(body.utm?.source, 100),
        medium: boundedText(body.utm?.medium, 100),
        campaign: boundedText(body.utm?.campaign, 100),
      },
      screenResolution: boundedText(body.screenResolution, 30),
      viewport: boundedText(body.viewport, 30),
      language: boundedText(body.language, 30),
      timezone: boundedText(body.timezone, 80),
      connectionType: boundedText(body.connectionType, 30),
      isReturning: body.isReturning === true,
    },
    $max: {
      timeSpent: metric(body.timeSpent, 86400),
      scrollDepth: metric(body.scrollDepth, 100),
      clickCount: metric(body.clickCount, 100000),
      pageViews: Math.max(1, metric(body.pageViews, 100000)),
    },
    $min: { bounced: body.bounced !== false },
    $set: { exitPage: page },
    ...(activities.length ? { $addToSet: { activities: { $each: activities } } } : {}),
  };
  let result;
  try {
    result = await Models.VisitorRecord.updateOne(filter, update, { upsert: true, setDefaultsOnInsert: false });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const retry = await Models.VisitorRecord.updateOne(filter, update);
    if (!retry.matchedCount) return res.status(409).json({ error: "Page view ID already in use" });
  }
  if (result?.upsertedCount) {
    const location = await resolveVisitorLocation(ip, body.location);
    if (location.city) await Models.VisitorRecord.updateOne(filter, { $set: { location } });
  }
  res.json({ ok: true });
}

router.post("/visitors/track", async (req, res) => {
  try {
    // Use the real IP resolved by the client's browser (via ipwho.is on the frontend)
    // Fall back to server-side headers only if frontend didn't send it
    let ip = req.body.resolvedIp || req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || req.ip || "unknown";
    if (ip && ip.includes(',')) ip = ip.split(',')[0].trim();
    if (ip.includes("::ffff:")) ip = ip.split(":").pop();

    if (req.body.pageViewID) return await savePageView(req, res, ip);
    const location = await resolveVisitorLocation(ip, req.body.location);

    await Models.VisitorRecord.create({
      ip,
      location,
      page: req.body.page || "/",
      device: req.body.device || "desktop",
      browser: req.body.browser || "unknown",
      os: req.body.os || "unknown",
      userAgent: req.headers['user-agent'] || "unknown",
      referrer: req.body.referrer || req.headers['referer'] || "direct",
      utm: req.body.utm || {},
      screenResolution: req.body.screenResolution || "unknown",
      language: req.body.language || "unknown",
      sessionID: req.body.sessionID || "unknown",
      timestamp: new Date()
    });

    const count = await Models.VisitorRecord.countDocuments({});
    res.json({ count: 56170 + count });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


router.put("/collection/stories/:id/view", async (req, res) => {
  try {
    const { device } = req.body;
    const ip = req.ip || req.connection.remoteAddress || "unknown";
    const log = { type: 'view', ip, device: device || req.headers['user-agent'] || 'unknown', timestamp: new Date() };
    await Models.Story.findByIdAndUpdate(req.params.id, { 
      $inc: { views: 1 }, 
      $push: { analyticsLogs: log } 
    });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});



router.post("/collection/stories/:id/comment", checkBan, async (req, res) => {
  try {
    const ip = req.ip || req.connection.remoteAddress || "unknown";
    const story = await Models.Story.findById(req.params.id);
    
    if (!story || story.allowComments === false) return res.status(403).json({ error: "Comments are turned off for this story. 🤫" });

    const userComments = (story.comments || []).filter(c => c.ip === ip);
    if (userComments.length >= 3) {
      BANNED_IPS.set(ip, Date.now() + 30 * 60 * 1000); // 30 min ban
      return res.status(403).json({ error: "Woah there! 🐾 You've left 3 comments. Let's give others a chance! ✨" });
    }

    const { text, device } = req.body;
    const devStr = device || req.headers['user-agent'] || 'unknown';
    const newComment = { id: Date.now().toString(), text, createdAt: new Date(), ip, device: devStr };
    const log = { type: 'comment', ip, device: devStr, timestamp: new Date() };
    
    await Models.Story.findByIdAndUpdate(req.params.id, {
       $push: { comments: newComment, analyticsLogs: log }
    });
    res.json(newComment);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post("/collection/stories/:id/react", checkBan, async (req, res) => {
  try {
    const ip = req.ip || req.connection.remoteAddress || "unknown";
    const story = await Models.Story.findById(req.params.id);
    if (!story) return res.status(404).json({ error: "Story not found! 🤷‍♂️" });

    const reactedIPs = story.reactedIPs || [];
    if (reactedIPs.includes(ip)) {
      BANNED_IPS.set(ip, Date.now() + 15 * 60 * 1000); // 15 min ban
      return res.status(403).json({ error: "You already styled this story with some love! 💖" });
    }

    const { type } = req.body;
    await Models.Story.findByIdAndUpdate(req.params.id, { 
      $inc: { [`reacts.${type}`]: 1 },
      $push: { reactedIPs: ip }
    });
    res.json({ success: true });
  } catch(err) { res.status(500).json({error: err.message}); }
});

router.put("/singleton/:name", async (req, res) => {
  const isAbout = req.params.name === "about";
  const Model = isAbout ? Models.About : Models.Settings;
  try {
    const body = { ...req.body };
    delete body.id;
    let data = await Model.findOne({});
    if (data) {
      data = await Model.findOneAndUpdate({}, body, { new: true });
    } else {
      data = await Model.create(body);
    }
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});



export default router;
