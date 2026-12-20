export const isVideoFile = (source: string) => /\.(mp4|webm|mov|m4v|ogv|ogg|m3u8)(?:[?#]|$)/i.test(source);

export const playableSource = (source: string) =>
  /^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/.*\.mov(?:[?#]|$)/i.test(source)
    ? source.replace("/video/upload/", "/video/upload/f_mp4/").replace(/\.mov(?=[?#]|$)/i, ".mp4")
    : source;

export function videoPoster(source: string) {
  if (!/^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\//i.test(source)) return undefined;
  return source.split(/[?#]/, 1)[0].replace("/video/upload/", "/video/upload/so_0/").replace(/\.[^/.]+$/, "") + ".jpg";
}

export function youtubeVideoId(source: string) {
  return source.match(/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|shorts\/|live\/|.*[?&]v=)|youtu\.be\/)([\w-]{11})(?![\w-])/)?.[1];
}
