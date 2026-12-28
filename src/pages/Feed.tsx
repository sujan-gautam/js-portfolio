import "@/components/feed/feed.css";
import { useFeedViewport, useActiveFeedPost, usePostMediaSize } from "@/components/feed/useFeedLayout";
import { usePostAudio, type PostAudioState, type PostAudioPlayer } from "@/components/feed/usePostAudio";
import { contentTracking } from "@/lib/contentTracking";
import { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { feedAPI, FeedPost, settingsDB, AdminSettings } from "@/lib/adminData";
import { SmartText } from "@/components/ui/SmartText";
import { 
  Heart, MessageCircle, Share2, MoreHorizontal,
  ChevronLeft, ChevronRight, Music, Volume2, VolumeX,
  MapPin, Pin, PlayCircle, Maximize2,
  Link, Flag, User, EyeOff
} from "lucide-react";
import YouTube from "react-youtube";
import { useAuth } from "@/context/AuthContext";
import { API_BASE } from "@/config";
import axios from "axios";
import { Skeleton } from "@/components/ui/skeleton";
import { CommentSection } from "@/components/CommentSection";
import { PollCard } from "@/components/PollCard";
import SEO from "@/components/SEO";
import StoriesSection from "@/components/VersionedStories";
import { RestrictedPostPrompt } from "@/components/RestrictedPostPrompt";
import { FeedMediaViewer } from "@/components/FeedMediaViewer";
import { isVideoFile, playableSource, videoPoster, youtubeVideoId } from "@/lib/media";

const postDateFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const desktopMediaHeight = "sm:h-[min(calc((100vw_-_4rem)*9/16),21.375rem,65dvh)]";
const postAction = "inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring";

type BlogArticle = FeedPost & { _id?: string; status?: string; excerpt?: string; seo?: { description?: string }; categoryName?: string };
const reportActivity = (action: string, name: string, detail: string) =>
  (window as Window & { reportActivity?: (action: string, name: string, detail: string) => void }).reportActivity?.(action, name, detail);

const PostCard = ({ 
  post: initialPost, 
  showAlert, 
  globalMute, 
  setGlobalMute, 
  isActive,
  audioStatus,
  retryAudio,
  settings,
  ytPlayer
}: { 
  post: FeedPost; 
  showAlert: (msg: string) => void; 
  globalMute: boolean; 
  setGlobalMute: (v: boolean) => void;
  isActive: boolean;
  audioStatus: PostAudioState;
  retryAudio: () => void;
  settings: AdminSettings | null;
  ytPlayer: PostAudioPlayer | null;
}) => {
  const mediaHeight = `feed-fit-media h-[min(125vw,70svh)] ${desktopMediaHeight}`;
  const { user } = useAuth();
  const [post, setPost] = useState(initialPost);
  const isLocked = post.locked || (post.membersOnly && !user);
  const [hasLiked, setHasLiked] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(`feed_liked_${initialPost.id}`) === 'true';
    }
    return false;
  });
  const [expandedMediaIndex, setExpandedMediaIndex] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isHidden, setIsHidden] = useState(false);
  const hasTrackedView = useRef(false);
  const visibleStartRef = useRef<number | null>(null);
  const postRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const isMusicActive = isActive && audioStatus === "playing";
  usePostMediaSize(postRef, !isLocked && !isHidden);

  const getYTThumbnail = (url: string) => {
    const id = youtubeVideoId(url);
    return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
  };

  const imagesList = post.images?.length ? post.images : (post.image ? [post.image] : []);
  
  // Create a unified list of media items from both images array and videoUrl
  const allMediaUrls = [...imagesList];
  if (post.videoUrl && !allMediaUrls.includes(post.videoUrl)) {
    allMediaUrls.push(post.videoUrl);
  }

  const mediaItems = allMediaUrls.map(url => ({
    type: isVideoFile(url) || youtubeVideoId(url) ? 'video' as const : 'image' as const,
    url
  }));

  const [isExpanded, setIsExpanded] = useState(false);
  const [hasDomOverflow, setHasDomOverflow] = useState(false);
  const textContentRef = useRef<HTMLDivElement>(null);

  const isTextOnly = post.type === "text" || (!mediaItems.length && !post.videoUrl && post.type !== "poll" && post.type !== "article");

  const isContentLong = useMemo(() => {
    if (!post.content) return false;
    const trimmed = post.content.trim();
    const lines = trimmed.split('\n').filter(line => line.trim().length > 0);
    return trimmed.length > 260 || lines.length > 3;
  }, [post.content]);

  useEffect(() => {
    if (textContentRef.current && isTextOnly) {
      if (textContentRef.current.scrollHeight > 105) {
        setHasDomOverflow(true);
      }
    }
  }, [post.content, isTextOnly]);

  const isTooLong = isContentLong || hasDomOverflow;
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const longCaption = (post.caption?.length || 0) > 160 || (post.caption?.split("\n").length || 0) > 2;

  useEffect(() => {
    if (!isActive || isLocked) return;
    visibleStartRef.current = Date.now();
    const timer = setTimeout(() => {
      if (!hasTrackedView.current) { feedAPI.trackView(post.id); hasTrackedView.current = true; }
    }, 2000);
    return () => {
      clearTimeout(timer);
      if (visibleStartRef.current) {
        const duration = (Date.now() - visibleStartRef.current) / 1000;
        if (duration >= 1.5) reportActivity('section_view', `Feed Post: ${post.articleTitle || post.content?.substring(0, 30) || 'Untitled Post'}`, `Viewed post for ${Math.round(duration)}s`);
        visibleStartRef.current = null;
      }
    };
  }, [isActive, isLocked, post.id, post.articleTitle, post.content]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isActive && !isLocked && expandedMediaIndex === null) void video.play().catch(() => {});
    else video.pause();
    return () => video.pause();
  }, [isActive, activeIndex, isLocked, expandedMediaIndex]);

  const formatCount = (num: number) => {
    if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return num.toString();
  };

  const openFullscreen = (e: React.MouseEvent, url?: string) => {
    e.stopPropagation();
    if (isLocked) return;
    
    videoRef.current?.pause();
    const index = mediaItems.findIndex((item) => item.url === (url || post.videoUrl));
    setExpandedMediaIndex(index < 0 ? activeIndex : index);
  };

  const handleMuteToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isActive && audioStatus === "unavailable") { setGlobalMute(false); retryAudio(); return; }
    const nextMute = !globalMute;
    setGlobalMute(nextMute);
    if (ytPlayer && typeof ytPlayer.unMute === 'function') {
      try {
        if (nextMute) {
          ytPlayer.mute();
        } else {
          ytPlayer.unMute();
          ytPlayer.setVolume(100);
          ytPlayer.playVideo(); // Force play explicitly on interaction for iOS
        }
      } catch { /* Playback may require another user gesture. */ }
    }
  };

  const handleReact = async (type: string) => {
    if (isLocked) return;
    if (type === "like") {
       setHasLiked(true);
       if (typeof window !== 'undefined') localStorage.setItem(`feed_liked_${post.id}`, 'true');
    }

    try {
      const updated = await feedAPI.react(post.id, type);
      if (updated) {
        // Re-map blog fields if this is an integrated article to prevent layout shifts
        if (post.type === "article") {
          setPost({
            ...updated,
            type: "article",
            articleTitle: updated.title || post.articleTitle,
            articleCover: updated.featuredImage || post.articleCover,
            articleContent: updated.content || post.articleContent
          });
        } else {
          setPost(updated);
        }
        const titleStr = post.articleTitle || post.content?.substring(0, 30) || 'Post';
        reportActivity('react_story', `Reacted to post: ${titleStr}`, `Reaction: ${type}`);
      }
    } catch (err) {
      if (axios.isAxiosError<{ error?: string }>(err) && err.response?.data?.error) showAlert(err.response.data.error);
    }
  };

  const getPostUrl = () => new URL(`/post/${encodeURIComponent(post.id)}`, window.location.origin).href;

  const handleShare = async () => {
    if (isLocked) return;
    try {
      await feedAPI.trackShare(post.id);
      setPost(p => ({ ...p, shares: (p.shares || 0) + 1 }));
      if (navigator.share) {
        navigator.share({ title: "Sujan's Feed", text: post.content || post.pollQuestion || "", url: getPostUrl() });
      } else {
        navigator.clipboard.writeText(getPostUrl());
      }
      const titleStr = post.articleTitle || post.content?.substring(0, 30) || 'Post';
      reportActivity('click', `Shared post: ${titleStr}`, `Shared or copied link`);
    } catch (err) {
      if (axios.isAxiosError<{ error?: string }>(err) && err.response?.data?.error) showAlert(err.response.data.error);
    }
  };

  const articleExcerpt = post.content && post.content !== post.articleTitle
    ? post.content
    : post.seoDescription !== post.articleTitle ? post.seoDescription : undefined;
  const totalReacts = Object.values(post.reactions || {}).reduce((a, b) => a + b, 0);

  const published = new Date(post.createdAt);

  if (isHidden) {
    return (
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <EyeOff size={16} aria-hidden="true" />
        <p>Post hidden</p>
        <button onClick={() => setIsHidden(false)} className="ml-auto min-h-11 text-red-500 hover:underline">Undo</button>
      </div>
    );
  }

  return (
    <>
      <div ref={postRef} className="feed-post relative" data-post-active={isActive} data-expanded={isExpanded || captionExpanded} data-audio-state={post.musicVideoId ? audioStatus : undefined}>
        {/* Post Header */}
        <div className="mb-3 flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-secondary text-secondary-foreground">
             {settings?.feedProfileImage ? (
               <img src={settings.feedProfileImage} alt="" className="w-full h-full object-cover" />
             ) : (
               <span className="text-sm font-semibold">{(settings?.feedProfileName || "S")[0]}</span>
             )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-sm font-semibold text-foreground">
                {settings?.feedProfileName || "Sujan Gautam"}
              </p>
              {post.pinned && (
                <div className="flex shrink-0 items-center gap-1 text-xs text-red-500">
                  <Pin size={12} aria-hidden="true" />
                  <span>Pinned</span>
                </div>
              )}
            </div>
            <div className="feed-post-audio mt-0.5 flex min-w-0 items-center gap-2 overflow-hidden text-xs text-muted-foreground">
               {Number.isFinite(published.getTime()) && (
                 <time className="shrink-0" dateTime={published.toISOString()}>{postDateFormat.format(published)}</time>
               )}
               {post.musicVideoId && !isLocked && (
                 <>
                   <div className="flex min-w-0 items-center gap-1" title={audioStatus === "unavailable" && isActive ? "Audio unavailable" : post.musicTitle}>
                      <Music size={10} className={isMusicActive ? "text-red-500" : "text-muted-foreground"} />
                      <p className="text-[11px] text-muted-foreground font-medium truncate max-w-[140px]">
                        {post.musicTitle || "Original Audio"}
                      </p>
                   </div>
                 </>
               )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {post.musicVideoId && !isLocked && (
              <button 
                onClick={handleMuteToggle}
                className="text-muted-foreground hover:text-white transition-colors px-1 h-8 w-8 flex items-center justify-center rounded-full hover:bg-white/5"
                aria-label={audioStatus === "unavailable" && isActive ? "Retry audio" : globalMute ? "Unmute audio" : "Mute audio"}
                title={audioStatus === "unavailable" && isActive ? "Audio unavailable. Tap to retry." : globalMute ? "Unmute audio" : "Mute audio"}
              >
                {globalMute ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
            )}
            <div className="relative">
              <button 
                onClick={() => setMenuOpen(!menuOpen)}
                aria-label="Post options"
                aria-expanded={menuOpen}
                className={postAction}
              >
                <MoreHorizontal size={20} />
              </button>

            {/* Dropdown Menu */}
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-[999]" onClick={() => setMenuOpen(false)} />
                <div className="absolute top-full right-0 mt-2 w-[190px] bg-popover border border-border rounded-lg shadow-lg z-[1000] overflow-hidden animate-in fade-in zoom-in-95 duration-200 origin-top-right">
                  <div className="p-1.5 space-y-0.5">
                    <button 
                      onClick={() => {
                        navigator.clipboard.writeText(getPostUrl());
                        showAlert("Link copied! 🔗");
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-white/5 rounded-xl transition-all group"
                    >
                      <Link size={14} strokeWidth={2} className="text-white/40 group-hover:text-white" />
                      <span className="text-[13px] font-medium text-white/80">Copy Link</span>
                    </button>
                    
                    <a 
                      href="/about" 
                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-white/5 rounded-xl transition-all group"
                      onClick={() => setMenuOpen(false)}
                    >
                      <User size={14} strokeWidth={2} className="text-white/40 group-hover:text-white" />
                      <span className="text-[13px] font-medium text-white/80">About Account</span>
                    </a>

                    <button 
                      onClick={() => {
                        setIsHidden(true);
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-white/5 rounded-xl transition-all group"
                    >
                      <EyeOff size={14} strokeWidth={2} className="text-white/40 group-hover:text-white" />
                      <span className="text-[13px] font-medium text-white/80">Not Interested</span>
                    </button>

                    <div className="h-[1px] bg-white/5 my-1 mx-2" />

                    <button 
                      onClick={() => {
                        showAlert("Post reported! 🙏");
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-white/5 rounded-xl transition-all group"
                    >
                      <Flag size={14} strokeWidth={2} className="text-red-400/60 group-hover:text-red-400" />
                      <span className="text-[13px] font-medium text-red-400/80">Report Post</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
          </div>
        </div>

        {/* Members Only Gating */}
        {isLocked ? (
          <div className="pb-4">
            <RestrictedPostPrompt />
          </div>
        ) : (
          <>
            {/* Content */}
            {post.content && post.type !== 'article' && (
              <div className="pb-4">
                <div
                  ref={textContentRef}
                  className={`whitespace-pre-line break-words text-base leading-relaxed text-foreground ${
                    post.textLayout === 'quote' ? 'text-lg italic' : ''
                  } ${isTooLong && !isExpanded ? (isTextOnly ? 'line-clamp-4' : 'line-clamp-3') : ''}`}
                >
                  <SmartText text={post.content} />
                </div>

                {isTooLong && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isExpanded) {
                        postRef.current?.closest("article")?.scrollIntoView({ block: "start" });
                      }
                      const next = !isExpanded;
                      setIsExpanded(next);
                      reportActivity(
                        'click',
                        `Post text ${next ? 'expanded (see more...)' : 'collapsed (see less...)'}`,
                        post.content?.substring(0, 40)
                      );
                    }}
                    aria-expanded={isExpanded}
                    className="feed-expand mt-2 min-h-11 text-sm font-medium text-red-500 hover:underline"
                  >
                    {isExpanded ? "Show less" : "Read more"}
                  </button>
                )}
              </div>
            )}

        {/* Video / Reel - Only show if not in carousel or if standalone */}
        {mediaItems.length === 1 && mediaItems[0].type === "video" && (
          <div className="relative -mx-3 mb-4 overflow-hidden border-y border-border bg-black sm:mx-0 sm:rounded-lg sm:border">
            {youtubeVideoId(mediaItems[0].url) ? (
              <div className="w-full relative cursor-pointer" onClick={openFullscreen}>
                 <img src={getYTThumbnail(mediaItems[0].url) || ""} className={`w-full object-contain ${mediaHeight}`} />
                 <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                    <div className="w-14 h-14 rounded-full bg-black/40 backdrop-blur-md border border-white/10 flex items-center justify-center">
                       <PlayCircle size={24} className="text-white" />
                    </div>
                 </div>
              </div>
            ) : (
              <video 
                ref={videoRef} 
                src={playableSource(mediaItems[0].url)}
                poster={videoPoster(mediaItems[0].url)}
                preload="metadata"
                loop 
                playsInline 
                muted 
                autoPlay={isActive && expandedMediaIndex === null}
                controls 
                className={`w-full bg-black object-contain ${mediaHeight}`}
              />
            )}
            <button type="button" aria-label="Expand media" onClick={(event) => openFullscreen(event, mediaItems[activeIndex]?.url)} className="absolute right-2 top-2 z-10 grid size-11 place-items-center rounded-full bg-black/40 text-white hover:bg-black/60">
              <Maximize2 size={18} />
            </button>
          </div>
        )}

        {/* Media Carousel (Images & Videos) */}
        {mediaItems.length > 0 && (mediaItems.length > 1 || mediaItems[0].type === "image") && (
          <div className="group relative -mx-3 mb-4 w-[calc(100%+1.5rem)] sm:mx-0 sm:w-full">
            <div className="relative overflow-hidden border-y border-border bg-card sm:rounded-md sm:border">
              <div 
                className={`flex w-full transition-transform duration-300 ease-out motion-reduce:transition-none ${mediaHeight}`}
                style={{ transform: `translateX(-${activeIndex * 100}%)` }}
              >
                {mediaItems.map((item, i) => (
                  <div key={i} data-feed-slide className="flex h-full w-full shrink-0 items-center justify-center bg-[#0a0a0a]">
                    {item.type === "image" ? (
                      <img 
                        src={item.url} 
                        alt={post.imageCaptions?.[i] || post.content || post.caption || "Post image"}
                        loading={i === activeIndex ? "eager" : "lazy"}
                        decoding="async"
                        className="h-full w-full cursor-zoom-in object-contain"
                        onClick={(event) => openFullscreen(event, item.url)}
                      />
                    ) : (
                      <div className="h-full w-full relative">
                         {item.url.includes('youtube.com') || item.url.includes('youtu.be') ? (
                           <div className="relative h-full w-full cursor-pointer" onClick={(e) => { e.stopPropagation(); openFullscreen(e, item.url); }}>
                             <img src={getYTThumbnail(item.url) || ""} className="h-full w-full object-contain" />
                             <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                                <div className="w-14 h-14 rounded-full bg-black/40 backdrop-blur-md border border-white/10 flex items-center justify-center">
                                   <PlayCircle size={24} className="text-white" />
                                </div>
                             </div>
                           </div>
                         ) : (
                           <video 
                             ref={i === activeIndex ? videoRef : null}
                             src={i === activeIndex ? playableSource(item.url) : undefined}
                             poster={videoPoster(item.url)}
                             preload={i === activeIndex ? "auto" : "none"}
                             loop 
                             playsInline 
                             muted 
                             autoPlay={isActive && i === activeIndex && expandedMediaIndex === null}
                             controls
                             className="h-full w-full bg-black object-contain"
                           />
                         )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              
              {mediaItems.length > 1 && (
                 <>
                   {activeIndex > 0 && (
                     <button 
                       onClick={(e) => { e.stopPropagation(); setActiveIndex(p => p - 1) }} 
                       aria-label="Previous media"
                       className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/10 backdrop-blur-xl flex items-center justify-center text-white hover:bg-white/20 transition-all border border-white/10 z-10 shadow-2xl"
                     >
                       <ChevronLeft size={16} />
                     </button>
                   )}
                   {activeIndex < mediaItems.length - 1 && (
                     <button 
                       onClick={(e) => { e.stopPropagation(); setActiveIndex(p => p + 1) }} 
                       aria-label="Next media"
                       className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/10 backdrop-blur-xl flex items-center justify-center text-white hover:bg-white/20 transition-all border border-white/10 z-10 shadow-2xl"
                     >
                       <ChevronRight size={16} />
                     </button>
                   )}
                   <span aria-live="polite" className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/50 px-2.5 py-1 text-xs tabular-nums text-white">
                     {activeIndex + 1} / {mediaItems.length}
                   </span>
                 </>
              )}
            </div>
            <button type="button" aria-label="Expand media" onClick={(event) => openFullscreen(event, mediaItems[activeIndex]?.url)} className="absolute right-2 top-2 z-10 grid size-11 place-items-center rounded-full bg-black/40 text-white hover:bg-black/60">
              <Maximize2 size={18} />
            </button>
          </div>
        )}

        {/* Link Preview */}
        {post.linkPreview?.url && (
          <div className="mb-4">
            <a 
              href={post.linkPreview.url} 
              target="_blank" 
              rel="noopener noreferrer"
              className="block group/link overflow-hidden rounded-md border border-border bg-card hover:border-primary transition-colors"
            >
              {post.linkPreview.image && (
                <div data-feed-ratio={1 / 1.91} className="feed-fit-media aspect-[1.91/1] w-full overflow-hidden border-b border-white/5 bg-black">
                  <img src={post.linkPreview.image} alt="" className="w-full h-full object-cover transition-transform duration-700 group-hover/link:scale-105" />
                </div>
              )}
              <div className="p-4 space-y-1">
                <div className="flex items-center gap-2">
                   <span className="text-xs font-medium text-muted-foreground">{post.linkPreview.domain || 'LINK'}</span>
                </div>
                <h4 className="text-[14px] font-bold text-white/90 line-clamp-1 leading-tight">{post.linkPreview.title || post.linkPreview.url}</h4>
                {post.linkPreview.description && (
                  <p className="text-[12px] text-muted-foreground line-clamp-2 leading-relaxed mt-1 font-medium">{post.linkPreview.description}</p>
                )}
              </div>
            </a>
          </div>
        )}
            
            {post.caption && (
              <div className="pb-3">
                <div className="bg-white/[0.03] border border-white/[0.05] rounded-xl p-3.5 relative">
                   <p className={`text-white/80 text-[13px] ${longCaption && !captionExpanded ? "line-clamp-2" : ""}`}>{post.caption}</p>
                   {longCaption && <button type="button" aria-expanded={captionExpanded} className="feed-expand min-h-11 text-sm text-red-500" onClick={() => setCaptionExpanded(value => !value)}>{captionExpanded ? "Show less caption" : "Read caption"}</button>}
                </div>
              </div>
            )}
            {post.location && (
              <div className="pb-2 flex items-center gap-1.5 text-white/40 text-[12px] font-medium">
                <MapPin size={13} className="text-red-500" />{post.location}
              </div>
            )}


        {post.type === "article" && (
          <a
            href={`/post/${post.id}`}
            className="group/article mb-2 block rounded-sm border-t border-border pt-4 pb-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-semibold text-red-500">{post.category || "Article"}</span>
              {!!post.readTime && <span>{post.readTime} min read</span>}
            </div>
            {post.articleTitle && (
              <h2 className="mt-2 line-clamp-3 break-words font-poppins text-2xl font-semibold leading-tight tracking-tight text-foreground group-hover/article:underline sm:text-4xl">
                {post.articleTitle}
              </h2>
            )}

            <div className={`mt-4 grid items-center gap-4 ${post.articleCover ? "sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] sm:gap-6" : ""}`}>
              {post.articleCover && (
                <img
                  src={post.articleCover}
                  alt=""
                  loading="lazy"
                  data-feed-ratio="0.5" className="feed-fit-media aspect-[2/1] w-full rounded-md object-contain"
                />
              )}
              <div className={post.articleCover ? "min-w-0 sm:order-first" : "min-w-0"}>
                {articleExcerpt && (
                  <p className="line-clamp-2 max-w-prose text-base leading-relaxed text-muted-foreground sm:line-clamp-3">
                    {articleExcerpt}
                  </p>
                )}
                <span className={`inline-flex items-center gap-1.5 text-sm font-medium text-foreground ${articleExcerpt ? "mt-3" : ""}`}>
                  Read article
                  <ChevronRight size={16} aria-hidden="true" className="motion-safe:transition-transform motion-safe:group-hover/article:translate-x-1" />
                </span>
              </div>
            </div>
          </a>
        )}

        {/* Poll */}
        {post.type === "poll" && (
          <div className="pb-4">
            <PollCard post={post} onUpdate={setPost} showAlert={showAlert} />
          </div>
        )}

        {/* Tags */}
        {post.tags?.length ? (
          <div className="flex gap-3 overflow-x-auto whitespace-nowrap pb-2 [scrollbar-width:none]">
            {post.tags.map((t, i) => <span key={`${t}-${i}`} className="text-sm text-muted-foreground">#{t}</span>)}
          </div>
        ) : null}

          </>
        )}

        {!isLocked && (
          <div className="feed-actions -mx-2 flex shrink-0 items-center gap-x-2 sm:gap-x-4">
            <button onClick={() => handleReact("like")} className={postAction} aria-label={`Like post (${totalReacts} reactions)`}>
              <Heart size={16} aria-hidden="true" className={hasLiked ? "fill-current text-red-500" : ""} />
              {formatCount(totalReacts)}
            </button>
            <CommentSection
              post={post}
              onCommentsChange={(comments) => setPost((current) => ({ ...current, comments }))}
              trigger={
                <button className={postAction} aria-label={`Open comments (${post.comments?.length ?? 0})`}>
                  <MessageCircle size={16} aria-hidden="true" />
                  {formatCount(post.comments?.length ?? 0)}
                </button>
              }
            />
            <button onClick={handleShare} className={`ml-auto ${postAction}`}>
              <Share2 size={16} aria-hidden="true" />
              Share
            </button>
          </div>
        )}

      </div>

      <FeedMediaViewer
        items={mediaItems}
        index={expandedMediaIndex}
        caption={post.type === "article" ? post.articleTitle : post.content || post.caption}
        onIndexChange={(index) => {
          videoRef.current?.pause();
          setExpandedMediaIndex(index);
          if (index !== null) setActiveIndex(index);
        }}
      />
    </>
  );
};

// ── Main Feed Page ────────────────────────────────────
const Feed = () => {
  const { user, loading: authLoading } = useAuth();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  const [globalMute, setGlobalMute] = useState(true);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLElement>(null);
  useFeedViewport(mainRef);
  const activePostId = useActiveFeedPost(scrollRef, posts.map(post => post.id).join(":"));
  const activePost = posts.find(post => post.id === activePostId);
  const musicData = useMemo(() => activePost?.musicVideoId && !activePost.locked && (!activePost.membersOnly || user)
    ? { id: activePost.id, videoId: activePost.musicVideoId, startTime: activePost.musicStartTime || 0, endTime: activePost.musicEndTime || undefined }
    : null, [activePost, user]);
  const audio = usePostAudio(musicData, globalMute);
  const ytPlayer = audio.player;
  const playerOptions = useMemo(() => ({ width: "200", height: "200", playerVars: { autoplay: 0, mute: 1, origin: window.location.origin, controls: 0, rel: 0 } }), []);


  useEffect(() => {
    const siteName = "Sujan Gautam | Sujan1919";
    const profession = "Software Developer & UI Architect";
    const title = `Feed | ${siteName} | ${profession}`;
    const desc = "Stay updated with the latest posts, projects, and insights from Sujan Gautam (sujan1919). Interactive feed featuring software development, UI/UX design, and creative technology.";
    const keywords = "Sujan Gautam Feed, Sujan1919 Posts, Software Developer Updates, Web Development Blog, Sujan Shrestha, Portfolio Feed";
    const url = "https://sujan1919.com.np/feed/";

    document.title = title;
    setMeta("description", desc);
    setMeta("keywords", keywords);
    setMeta("author", "Sujan Gautam");
    setMeta("og:title", title, true);
    setMeta("og:description", desc, true);
    setMeta("og:url", url, true);
    setMeta("og:type", "website", true);
    setMeta("twitter:card", "summary_large_image");
    setMeta("twitter:title", title);
    setMeta("twitter:description", desc);

    // Canonical
    let canonical = document.querySelector("link[rel='canonical']") as HTMLLinkElement;
    if (!canonical) { canonical = document.createElement("link"); canonical.rel = "canonical"; document.head.appendChild(canonical); }
    canonical.href = url;

    // JSON-LD Series schema
    const feedSchema = {
      "@context": "https://schema.org",
      "@type": "Series",
      "name": "Sujan Gautam's Feed",
      "description": desc,
      "url": url,
      "author": {
        "@type": "Person",
        "name": "Sujan Gautam",
        "jobTitle": "Software Developer"
      }
    };

    let el = document.getElementById("ld-feed");
    if (!el) { el = document.createElement("script"); el.id = "ld-feed"; (el as HTMLScriptElement).type = "application/ld+json"; document.head.appendChild(el); }
    el.textContent = JSON.stringify(feedSchema);

    return () => { document.getElementById("ld-feed")?.remove(); };
  }, []);

  function setMeta(key: string, value: string, isProp = false) {
    if (!value) return;
    const attr = isProp ? "property" : "name";
    let el = document.querySelector(`meta[${attr}="${key}"]`);
    if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
    el.setAttribute("content", value);
  }

  useEffect(() => {
    // Detect iOS
    const isIOSDevice = /iPad|iPhone|iPod/.test(navigator.userAgent) || 
                        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setGlobalMute(isIOSDevice);
    settingsDB.get().then(setSettings);
  }, []);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    setLoading(true);
    setPosts([]);

    Promise.all([
      feedAPI.getPosts(),
      axios.get(`${API_BASE}/collection/blog_posts`).catch(() => null)
    ]).then(([feedData, blogRes]) => {
      if (!active) return;
      const blogData: BlogArticle[] = Array.isArray(blogRes?.data) ? blogRes.data : [];
      
      // Map BlogPosts to FeedPost structure
      const mappedBlogs: FeedPost[] = blogData
        .filter((b) => b.status === "Published")
        .map((b) => ({
          id: b.id || b._id,
          content: (() => {
            const excerpt = b.excerpt?.trim();
            if (excerpt) return excerpt;
            if (!b.content) return "";
            const plain = b.content.replace(/<[^>]+>|&nbsp;/g, " ").replace(/\s+/g, " ").trim();
            const title = b.title || "";
            let snippet = plain;
            if (snippet.toLowerCase().startsWith(title.toLowerCase())) {
              snippet = snippet.slice(title.length).trim();
            }
            return snippet.slice(0, 160) + (snippet.length > 160 ? "..." : "");
          })(),
          seoDescription: b.seo?.description || b.excerpt,
          type: "article",
          articleTitle: b.title,
          articleCover: b.featuredImage,
          createdAt: b.createdAt,
          updatedAt: b.updatedAt,
          pinned: b.pinned || false,
          reactions: b.reactions || { heart: 0, fire: 0, like: 0, wow: 0, sad: 0 },
          views: b.views || 0,
          shares: b.shares || 0,
          comments: b.comments || [],
          category: b.categoryName || "Article",
          membersOnly: b.membersOnly,
          locked: b.locked,
          readTime: b.readTime
        }));

      // Merge and Sort: Pinned first, then by Date (Newest first)
      const combined = [...feedData, ...mappedBlogs].sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      setPosts(combined);
      setLoadFailed(!blogRes && combined.length === 0);
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setLoadFailed(true);
      setLoading(false);
    });
    return () => { active = false; };
  }, [authLoading, user?.id]);

  useEffect(() => {
    if (loading) return;
    const postId = new URLSearchParams(window.location.search).get("post");
    if (postId) {
      document.getElementById(`post-${postId}`)?.scrollIntoView({ block: "start" });
    }
  }, [loading]);

  const [firstPost, ...remainingPosts] = posts;
  const renderPost = (post: FeedPost, first = false) => (
    <article id={`post-${post.id}`} {...(!post.locked && (!post.membersOnly || user) ? contentTracking(post.type === "article" ? "article" : "post", post.id, post.articleTitle, post.createdAt) : {})} className="mx-auto w-full min-w-0 max-w-2xl px-3 sm:px-8">
      <div className={`border-b border-border ${first ? "py-4" : "py-5"} sm:py-6`}>
        <PostCard
          post={post}
          showAlert={setAlertMessage}
          globalMute={globalMute}
          setGlobalMute={setGlobalMute}
          isActive={activePostId === post.id}
          audioStatus={activePostId === post.id ? audio.status : "idle"}
          retryAudio={audio.retry}
          settings={settings}
          ytPlayer={ytPlayer}
        />
      </div>
    </article>
  );

  return (
    <>
      <SEO 
        title="Sujan Gautam | Feed"
        description="Notes on software, design, and recent projects by Sujan Gautam."
        url="https://www.sujan1919.com.np/feed/"
      />
    <main ref={mainRef} className="feed-screen flex flex-col pb-[calc(3.5rem_+_env(safe-area-inset-bottom,0px))] font-inter text-foreground sm:pb-[calc(3.25rem_+_env(safe-area-inset-bottom,0px))]">
      {/* System Alert Popup */}
      {alertMessage && createPortal(
        <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setAlertMessage(null)}>
          <div className="bg-[#1c1c1e] border border-white/10 w-[270px] rounded-2xl flex flex-col items-center overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <div className="p-6 flex flex-col items-center text-center gap-2 w-full pt-6 pb-5">
              <p className="text-[16px] font-bold text-white tracking-tight">System Alert</p>
              <p className="text-[13px] text-white/80 leading-relaxed font-medium">{alertMessage}</p>
            </div>
            <button onClick={() => setAlertMessage(null)} className="w-full py-3.5 border-t border-white/10 text-red-500 font-bold text-[15px] hover:bg-white/5 active:bg-white/10 transition-colors">
              OK
            </button>
          </div>
        </div>,
        document.body
      )}

      <section
        ref={scrollRef}
        aria-labelledby="feed-heading"
        aria-busy={loading}
        tabIndex={0}
        className="feed-scroll relative min-h-0 flex-1 [container-type:size] overflow-y-auto overscroll-y-contain [scrollbar-width:none] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:snap-y [@media(pointer:coarse)]:snap-mandatory"
      >
        <div data-feed-page data-feed-post-id={firstPost?.id} className="feed-page">
          <header className="mx-auto w-full max-w-2xl border-b border-border px-3 font-poppins sm:px-8">
            <h1 id="feed-heading" className="sr-only">Feed</h1>
            <StoriesSection showLabel={false} compact />
          </header>
          {loading ? (
            <div className="mx-auto w-full max-w-2xl px-3 sm:px-8">
              <p className="sr-only" role="status">Loading posts</p>
              {Array.from({ length: 2 }, (_, index) => (
                <div key={index} aria-hidden="true" className="space-y-4 border-b border-border py-5">
                  <div className="flex items-center gap-3">
                    <Skeleton className="size-10 rounded-full" />
                    <div className="space-y-2">
                      <Skeleton className="h-3 w-28" />
                      <Skeleton className="h-2.5 w-20" />
                    </div>
                  </div>
                  <Skeleton className="h-3 w-4/5" />
                  <Skeleton className="h-3 w-3/5" />
                </div>
              ))}
            </div>
          ) : firstPost ? (
            renderPost(firstPost, true)
          ) : (
            <p role="status" className="mx-auto w-full max-w-2xl px-5 py-8 text-sm text-muted-foreground sm:px-8">
              {loadFailed ? "Couldn’t load posts. Refresh to try again." : "No posts yet."}
            </p>
          )}
        </div>
        {remainingPosts.map((post) => (
          <div key={post.id} data-feed-page data-feed-post-id={post.id} className="feed-page">
            {renderPost(post)}
          </div>
        ))}
      </section>

      {/* Keep the shared player outside feed layout; failed audio never removes the active post. */}
      {posts.some(post => post.musicVideoId && !post.locked && (!post.membersOnly || user)) && <div className="feed-audio-player" aria-hidden="true">
        <YouTube videoId="" opts={playerOptions} onReady={audio.onReady} onStateChange={audio.onStateChange} onEnd={audio.onEnd} onError={audio.onError} />
      </div>}
    </main>
    </>
  );
};

export default Feed;
