export function blogSlug(value) {
  return String(value || "").normalize("NFKC").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 160).replace(/-$/, "");
}

export async function saveBlogPost(post, changes) {
  const previousSlug = post.slug;
  const previousTitle = post.title;
  const previousStatus = post.status;
  const body = { ...changes };
  for (const key of ["_id", "id", "__v", "slugHistory", "slugKeys", "comments", "reactions", "views", "createdAt", "updatedAt"]) delete body[key];
  post.set(body);
  const titleChanged = previousTitle !== post.title;
  const currentSlug = body.slug || previousSlug;
  const requested = !currentSlug || /^draft-\d+$/.test(currentSlug) || (titleChanged && currentSlug === previousSlug)
    ? post.title : currentSlug;
  const base = blogSlug(requested) || blogSlug(post.title) || "article";
  let slug = base;
  const history = [...new Set([...(post.slugHistory || []), previousSlug].filter(Boolean))];
  for (let attempt = 0; attempt < 3; attempt++) {
    const conflict = await post.constructor.exists({
      _id: { $ne: post._id }, $or: [{ slug }, { slugHistory: slug }, { slugKeys: slug }],
    });
    if (conflict || attempt > 0) slug = `${base}-${post._id}`;
    post.slug = slug;
    post.slugHistory = history.filter((value) => value !== slug);
    post.slugKeys = [slug, ...post.slugHistory];
    post.updatedAt = new Date();
    if (post.status === "Published" && !post.publishedAt) {
      post.publishedAt = previousStatus === "Published" ? post.createdAt || new Date() : new Date();
    }
    try {
      return await post.save();
    } catch (error) {
      if (error.code !== 11000 || attempt === 2) throw error;
    }
  }
}

export async function repairLegacyBlogSlugs(Model) {
  const posts = await Model.find({ slug: /^draft-\d+$/, title: { $not: /^\(Draft\)/i } }).limit(100);
  for (const post of posts) {
    try {
      await saveBlogPost(post, { slug: post.title });
    } catch (error) {
      // Another server may already have repaired or edited the same article.
      if (error.name !== "VersionError") throw error;
    }
  }
}
