"use client";

import React, { useState, useRef, useEffect } from "react";
import Image from "next/image";
import {
  getOptimizedImageUrl,
  getOptimizedVideoUrl,
} from "@/lib/cloudinaryUrl";
import {
  Play,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Compass,
  Heart,
} from "lucide-react";

interface ProductGalleryProps {
  images: string[];
  productName: string;
  videoUrl?: string;
  media360?: string[];
  isWishlisted?: boolean;
  onToggleWishlist?: () => void;
}

export const ProductGallery: React.FC<ProductGalleryProps> = ({
  images,
  productName,
  videoUrl,
  media360 = [],
  isWishlisted = false,
  onToggleWishlist,
}) => {
  const galleryImages = (images || [])
    .filter(Boolean)
    .map((img) => getOptimizedImageUrl(img, { width: 1200, quality: "auto" }));

  const optimizedVideoUrl = videoUrl
    ? getOptimizedVideoUrl(videoUrl)
    : undefined;

  const getYouTubeEmbedUrl = (url?: string): string | null => {
    if (!url) return null;
    const match = url.match(
      /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/
    );
    return match ? `https://www.youtube.com/embed/${match[1]}?rel=0&fs=0` : null;
  };
  const youtubeEmbedUrl = getYouTubeEmbedUrl(videoUrl);

  const hasVideo = !!videoUrl;
  const has360 = media360.length > 0;

  // Slide indices
  const videoSlideIndex = hasVideo ? galleryImages.length : -1;
  const media360SlideIndex = has360
    ? galleryImages.length + (hasVideo ? 1 : 0)
    : -1;
  const totalSlides =
    galleryImages.length + (hasVideo ? 1 : 0) + (has360 ? 1 : 0);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  // ── Hover Magnifier State ──
  const [magnifierState, setMagnifierState] = useState({
    px: 0,
    py: 0,
    width: 0,
    height: 0,
  });
  const [isHovering, setIsHovering] = useState(false);
  const [naturalSizes, setNaturalSizes] = useState<
    Record<number, { w: number; h: number }>
  >({});

  const handleContainerMouseEnter = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isDragging || isPointerDownRef.current || currentIndex >= galleryImages.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setMagnifierState({
        px: e.clientX - rect.left,
        py: e.clientY - rect.top,
        width: rect.width,
        height: rect.height,
      });
      setIsHovering(true);
    }
  };

  const handleContainerMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only magnify when on static image slides and not dragging
    if (isDragging || isPointerDownRef.current || currentIndex >= galleryImages.length) {
      if (isHovering) setIsHovering(false);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setMagnifierState({
        px: e.clientX - rect.left,
        py: e.clientY - rect.top,
        width: rect.width,
        height: rect.height,
      });
      if (!isHovering) setIsHovering(true);
    }
  };

  const handleContainerMouseLeave = () => {
    setIsHovering(false);
  };

  // ── 360° Media Interactive State ──
  const [angle360, setAngle360] = useState(0);
  const [isAutoRotate360, setIsAutoRotate360] = useState(false);
  const is360DraggingRef = useRef(false);
  const start360XRef = useRef(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const currentXRef = useRef(0);
  const isPointerDownRef = useRef(false);
  const isHorizontalSwipeRef = useRef<boolean | null>(null);

  // Auto-rotate 360 loop
  useEffect(() => {
    if (!isAutoRotate360 || currentIndex !== media360SlideIndex) return;
    const interval = setInterval(() => {
      setAngle360((prev) => (prev + 3) % 360);
    }, 40);
    return () => clearInterval(interval);
  }, [isAutoRotate360, currentIndex, media360SlideIndex]);

  // Navigate to slide and pause video if navigating away from it
  const goToSlide = (idx: number) => {
    if (totalSlides <= 0) return;
    const safeIdx = (idx + totalSlides) % totalSlides;
    if (safeIdx !== videoSlideIndex && videoRef.current) {
      videoRef.current.pause();
    }
    setCurrentIndex(safeIdx);
    setDragOffset(0);
    setIsDragging(false);
    setIsHovering(false);
  };

  const prevSlide = () => {
    goToSlide(currentIndex - 1);
  };

  const nextSlide = () => {
    goToSlide(currentIndex + 1);
  };

  // Autoplay video on entering video slide
  useEffect(() => {
    if (currentIndex === videoSlideIndex && videoRef.current) {
      videoRef.current.play().catch(() => {
        // Autoplay may be restricted by browser policy; user can click play
      });
    }
  }, [currentIndex, videoSlideIndex]);

  // ── Touch Gesture Handlers (Mobile & Tablet) ──
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    // If user touches near bottom of video player (native controls), don't intercept
    if (currentIndex === videoSlideIndex && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      if (touch.clientY - rect.top > rect.height * 0.72) {
        return;
      }
    }
    isPointerDownRef.current = true;
    startXRef.current = touch.clientX;
    startYRef.current = touch.clientY;
    currentXRef.current = touch.clientX;
    isHorizontalSwipeRef.current = null;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const diffX = touch.clientX - startXRef.current;
    const diffY = touch.clientY - startYRef.current;

    // Detect direction of gesture
    if (isHorizontalSwipeRef.current === null) {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absX > 6 || absY > 6) {
        isHorizontalSwipeRef.current = absX > absY;
      }
    }

    if (isHorizontalSwipeRef.current === true) {
      setIsDragging(true);
      currentXRef.current = touch.clientX;
      setDragOffset(diffX);
    }
  };

  const handleTouchEnd = () => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;

    if (isHorizontalSwipeRef.current === true) {
      const diffX = currentXRef.current - startXRef.current;
      const swipeThreshold = 35;
      if (diffX < -swipeThreshold) {
        nextSlide();
      } else if (diffX > swipeThreshold) {
        prevSlide();
      } else {
        setDragOffset(0);
        setIsDragging(false);
      }
    } else {
      setDragOffset(0);
      setIsDragging(false);
    }
    isHorizontalSwipeRef.current = null;
  };

  // ── Trackpad Horizontal Swipe Handler (Mac & Laptop Trackpads) ──
  const isWheelThrottledRef = useRef(false);
  const wheelDeltaAccumulatorRef = useRef(0);
  const wheelTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    // Detect horizontal trackpad swipe gesture
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 6) {
      if (isWheelThrottledRef.current) return;

      wheelDeltaAccumulatorRef.current += e.deltaX;

      if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = setTimeout(() => {
        wheelDeltaAccumulatorRef.current = 0;
      }, 180);

      const threshold = 25;
      if (wheelDeltaAccumulatorRef.current > threshold) {
        isWheelThrottledRef.current = true;
        wheelDeltaAccumulatorRef.current = 0;
        nextSlide();
        setTimeout(() => {
          isWheelThrottledRef.current = false;
        }, 400);
      } else if (wheelDeltaAccumulatorRef.current < -threshold) {
        isWheelThrottledRef.current = true;
        wheelDeltaAccumulatorRef.current = 0;
        prevSlide();
        setTimeout(() => {
          isWheelThrottledRef.current = false;
        }, 400);
      }
    }
  };

  // ── Mouse Drag Handlers (Desktop) ──
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, a, input, select")) return;
    if (currentIndex === videoSlideIndex && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      if (e.clientY - rect.top > rect.height * 0.72) {
        return;
      }
    }

    e.preventDefault(); // Prevents native image ghost drag & selection
    isPointerDownRef.current = true;
    startXRef.current = e.clientX;
    currentXRef.current = e.clientX;
    setIsDragging(false);
    setIsHovering(false);
  };

  // Global mouse tracking so dragging continues smoothly even if cursor leaves container
  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (!isPointerDownRef.current) return;
      const diffX = e.clientX - startXRef.current;
      if (Math.abs(diffX) > 6) {
        setIsDragging(true);
        currentXRef.current = e.clientX;
        setDragOffset(diffX);
      }
    };

    const handleGlobalMouseUp = () => {
      if (!isPointerDownRef.current) return;
      isPointerDownRef.current = false;
      const diffX = currentXRef.current - startXRef.current;
      const swipeThreshold = 35;
      if (diffX < -swipeThreshold && totalSlides > 0) {
        const safeIdx = (currentIndex + 1 + totalSlides) % totalSlides;
        if (safeIdx !== videoSlideIndex && videoRef.current) {
          videoRef.current.pause();
        }
        setCurrentIndex(safeIdx);
        setDragOffset(0);
        setIsDragging(false);
        setIsHovering(false);
      } else if (diffX > swipeThreshold && totalSlides > 0) {
        const safeIdx = (currentIndex - 1 + totalSlides) % totalSlides;
        if (safeIdx !== videoSlideIndex && videoRef.current) {
          videoRef.current.pause();
        }
        setCurrentIndex(safeIdx);
        setDragOffset(0);
        setIsDragging(false);
        setIsHovering(false);
      } else {
        setDragOffset(0);
        setIsDragging(false);
      }
    };

    window.addEventListener("mousemove", handleGlobalMouseMove);
    window.addEventListener("mouseup", handleGlobalMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleGlobalMouseMove);
      window.removeEventListener("mouseup", handleGlobalMouseUp);
    };
  }, [currentIndex, totalSlides, videoSlideIndex]);

  return (
    <div className="flex flex-col w-full rounded-none sm:rounded-2xl bg-white sm:border sm:border-slate-200/90 sm:p-4 sm:pb-5 gap-3">
      {/* ── Main Media Canvas ── */}
      <div
        ref={containerRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onMouseDown={handleMouseDown}
        onMouseEnter={handleContainerMouseEnter}
        onMouseMove={handleContainerMouseMove}
        onMouseLeave={handleContainerMouseLeave}
        onWheel={handleWheel}
        onDragStart={(e) => e.preventDefault()}
        className={`relative w-[calc(100%+2rem)] sm:w-full -mx-4 sm:mx-0 aspect-[4/3] sm:max-h-[380px] rounded-none sm:rounded-xl overflow-hidden bg-white border-b border-slate-200/60 sm:border-b-0 group flex items-center justify-center shrink-0 select-none touch-pan-y ${
          currentIndex < galleryImages.length ? "sm:cursor-crosshair" : ""
        }`}
        style={{
          cursor: isDragging
            ? "grabbing"
            : isHovering && currentIndex < galleryImages.length
              ? "crosshair"
              : totalSlides > 1
                ? "grab"
                : "default",
        }}
      >
        {/* Top Badges & Controls Overlay */}
        {currentIndex === videoSlideIndex && (
          <div className="absolute top-3 left-3 z-20 pointer-events-auto">
            <button
              type="button"
              onClick={() => goToSlide(0)}
              className="bg-white/95 hover:bg-white text-slate-800 hover:text-[#2563EB] backdrop-blur-xs px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 shadow-md border border-slate-200 transition-all cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 text-[#2563EB]" />
              <span>Back to Images</span>
            </button>
          </div>
        )}

        {/* ── Top-Right Upper Corner Wishlist Action Button ── */}
        {onToggleWishlist && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleWishlist();
            }}
            aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
            title={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
            className={`absolute top-3 right-3 sm:top-4 sm:right-4 z-30 w-10 h-10 sm:w-11 sm:h-11 rounded-full backdrop-blur-xs flex items-center justify-center border shadow-md active:scale-90 transition-all duration-200 cursor-pointer ${
              isWishlisted
                ? "bg-red-50/95 border-red-300 text-red-500 shadow-red-500/15"
                : "bg-white/95 hover:bg-white border-slate-200/90 text-slate-600 hover:text-red-500 hover:border-red-200 shadow-slate-900/10"
            }`}
          >
            <Heart
              className={`w-5 h-5 transition-all duration-300 ${
                isWishlisted
                  ? "fill-red-500 text-red-500 scale-110"
                  : "stroke-[2.2] group-hover:scale-110"
              }`}
            />
          </button>
        )}

        {/* Mobile Slide Counter Badge */}
        {totalSlides > 1 && (
          <div className="absolute bottom-3 right-3 sm:hidden bg-slate-900/70 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full backdrop-blur-xs z-20 pointer-events-none">
            {currentIndex + 1} / {totalSlides}
          </div>
        )}

        {/* Mobile Pagination Indicator Dots */}
        {totalSlides > 1 && totalSlides <= 8 && (
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-20 sm:hidden pointer-events-none">
            {Array.from({ length: totalSlides }).map((_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  currentIndex === i ? "w-4 bg-[#005CA9]" : "w-1.5 bg-slate-400/60"
                }`}
              />
            ))}
          </div>
        )}

        {/* Unified Slides Track (Smooth CSS Transform with Touch/Drag Support) */}
        {totalSlides === 0 ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-slate-300 gap-2 p-8 text-center">
            <span className="text-xs text-slate-400 font-bold">No product media uploaded</span>
          </div>
        ) : (
          <div
            className="flex w-full h-full"
            style={{
              transform: `translateX(calc(-${currentIndex * 100}% + ${dragOffset}px))`,
              transition: isDragging
                ? "none"
                : "transform 500ms cubic-bezier(0.25, 1, 0.5, 1)",
              willChange: "transform",
            }}
          >
            {/* 1. Image Slides */}
            {galleryImages.map((img, idx) => (
              <div
                key={`img-${idx}`}
                className="min-w-full w-full h-full shrink-0 relative overflow-hidden"
              >
                <Image
                  src={img}
                  alt={`${productName} image ${idx + 1}`}
                  fill
                  priority={idx === 0}
                  draggable={false}
                  sizes="(max-width: 768px) 100vw, 850px"
                  className="w-full h-full object-contain p-3 sm:p-5 pointer-events-none select-none"
                  onLoad={(e) => {
                    const imgEl = e.currentTarget;
                    if (imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
                      setNaturalSizes((prev) =>
                        prev[idx]?.w === imgEl.naturalWidth &&
                        prev[idx]?.h === imgEl.naturalHeight
                          ? prev
                          : {
                              ...prev,
                              [idx]: {
                                w: imgEl.naturalWidth,
                                h: imgEl.naturalHeight,
                              },
                            },
                      );
                    }
                  }}
                />
              </div>
            ))}

            {/* 2. Video Slide */}
            {hasVideo && (youtubeEmbedUrl || optimizedVideoUrl) && (
              <div
                key="video-slide"
                className="min-w-full w-full h-full shrink-0 relative flex items-center justify-center bg-slate-950 p-2 select-none"
              >
                {youtubeEmbedUrl ? (
                  <iframe
                    src={youtubeEmbedUrl}
                    title={`${productName} video`}
                    className="w-full h-full rounded-xl border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  />
                ) : (
                  <video
                    ref={videoRef}
                    src={optimizedVideoUrl}
                    controls
                    controlsList="nofullscreen"
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-contain rounded-xl"
                  />
                )}
              </div>
            )}

            {/* 3. 360° Interactive Slide */}
            {has360 && (
              <div
                key="360-slide"
                className="min-w-full w-full h-full shrink-0 relative flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-slate-50 to-slate-100 p-4 select-none"
                onMouseDown={(e) => {
                  is360DraggingRef.current = true;
                  start360XRef.current = e.clientX;
                }}
                onMouseMove={(e) => {
                  if (!is360DraggingRef.current) return;
                  const diff = e.clientX - start360XRef.current;
                  start360XRef.current = e.clientX;
                  setAngle360((prev) => (prev - diff * 0.8 + 360) % 360);
                }}
                onMouseUp={() => { is360DraggingRef.current = false; }}
                onMouseLeave={() => { is360DraggingRef.current = false; }}
                onTouchStart={(e) => {
                  if (e.touches.length === 1) {
                    is360DraggingRef.current = true;
                    start360XRef.current = e.touches[0].clientX;
                  }
                }}
                onTouchMove={(e) => {
                  if (!is360DraggingRef.current || e.touches.length !== 1) return;
                  const diff = e.touches[0].clientX - start360XRef.current;
                  start360XRef.current = e.touches[0].clientX;
                  setAngle360((prev) => (prev - diff * 0.8 + 360) % 360);
                }}
                onTouchEnd={() => { is360DraggingRef.current = false; }}
              >
                <div className="relative w-full h-44 sm:h-48 flex items-center justify-center cursor-ew-resize">
                  {(() => {
                    const frameIndex = media360.length > 1
                      ? Math.floor((angle360 / 360) * media360.length) % media360.length
                      : 0;
                    const current360Img = media360[frameIndex] || galleryImages[0];
                    return (
                      <div
                        className="relative w-full h-full flex items-center justify-center transition-transform duration-75"
                        style={{
                          transform: media360.length <= 1 ? `rotateY(${angle360}deg)` : undefined,
                          perspective: "800px",
                        }}
                      >
                        <Image
                          src={current360Img}
                          alt="360 view model"
                          fill
                          className="object-contain pointer-events-none"
                        />
                      </div>
                    );
                  })()}
                </div>

                {/* 360 Controls & Angle Indicator */}
                <div className="flex items-center gap-2 z-10 pt-1">
                  <div className="flex items-center gap-1.5 bg-slate-900/90 text-white px-3 py-1 rounded-full text-xs font-bold shadow-xs">
                    <Compass className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{Math.round(angle360)}°</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAutoRotate360((v) => !v)}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer ${
                      isAutoRotate360
                        ? "bg-[#005CA9] text-white"
                        : "bg-white text-slate-800 border border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <RotateCcw className={`w-3 h-3 ${isAutoRotate360 ? "animate-spin" : ""}`} />
                    <span>{isAutoRotate360 ? "Pause Spin" : "Auto Spin"}</span>
                  </button>
                  <span className="text-[10px] text-slate-500 font-semibold hidden sm:inline">
                    Drag horizontally to inspect 360°
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Circular Magnifying Glass Loupe (Desktop Hover) ── */}
        {isHovering && !isDragging && currentIndex < galleryImages.length && magnifierState.width > 0 && (() => {
          const LENS_SIZE = 168;
          const LENS_RADIUS = LENS_SIZE / 2;
          const ZOOM = 2.4;
          const cw = magnifierState.width;
          const ch = magnifierState.height;
          const nat = naturalSizes[currentIndex];
          // Match exact object-contain geometry so zoomed pixels align 1:1 with cursor without aspect distortion
          const scale =
            nat && nat.w > 0 && nat.h > 0 ? Math.min(cw / nat.w, ch / nat.h) : 1;
          const rw = nat && nat.w > 0 ? nat.w * scale : cw;
          const rh = nat && nat.h > 0 ? nat.h * scale : ch;
          const ox = (cw - rw) / 2;
          const oy = (ch - rh) / 2;
          const bgW = rw * ZOOM;
          const bgH = rh * ZOOM;
          const bgPosX = -((magnifierState.px - ox) * ZOOM - LENS_RADIUS);
          const bgPosY = -((magnifierState.py - oy) * ZOOM - LENS_RADIUS);

          return (
            <div
              aria-hidden="true"
              className="absolute pointer-events-none z-25 rounded-full hidden sm:block overflow-hidden will-change-transform bg-white"
              style={{
                width: LENS_SIZE,
                height: LENS_SIZE,
                left: magnifierState.px,
                top: magnifierState.py,
                transform: "translate(-50%, -50%)",
                backgroundImage: `url("${galleryImages[currentIndex]}")`,
                backgroundRepeat: "no-repeat",
                backgroundSize: `${bgW}px ${bgH}px`,
                backgroundPosition: `${bgPosX}px ${bgPosY}px`,
                border: "2.5px solid rgba(255, 255, 255, 0.96)",
                boxShadow:
                  "0 12px 30px -4px rgba(15, 23, 42, 0.35), 0 0 0 1px rgba(15, 23, 42, 0.14), inset 0 0 14px rgba(15, 23, 42, 0.14)",
              }}
            >
              {/* Subtle precision optical center reticle */}
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-[1px] bg-slate-900/25 pointer-events-none" />
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[1px] h-3 bg-slate-900/25 pointer-events-none" />
              {/* Realistic optical glass reflection sheen */}
              <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-transparent via-white/5 to-white/25 pointer-events-none" />
            </div>
          );
        })()}

        {/* Prev / Next Chevrons */}
        {totalSlides > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                prevSlide();
              }}
              className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 bg-white/90 hover:bg-white text-slate-700 hover:text-[#2563EB] rounded-full shadow-xs border border-slate-200/80 flex items-center justify-center transition-all cursor-pointer z-20 opacity-70 group-hover:opacity-100"
              aria-label="Previous Slide"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                nextSlide();
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 bg-white/90 hover:bg-white text-slate-700 hover:text-[#2563EB] rounded-full shadow-xs border border-slate-200/80 flex items-center justify-center transition-all cursor-pointer z-20 opacity-70 group-hover:opacity-100"
              aria-label="Next Slide"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* ── Centered Thumbnail Strip (Inside the gallery card) ── */}
      {totalSlides > 1 && (
        <div className="flex items-center justify-center flex-wrap gap-2.5 pt-0.5 px-2 sm:px-0 shrink-0">
          {galleryImages.map((img, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => goToSlide(idx)}
              className={`relative w-14 h-14 sm:w-16 sm:h-16 shrink-0 rounded-xl overflow-hidden transition-all bg-white cursor-pointer p-1.5 ${
                currentIndex === idx
                  ? "border-2 border-[#2563EB] shadow-xs ring-2 ring-blue-500/15"
                  : "border border-slate-200/90 hover:border-slate-300 opacity-85 hover:opacity-100"
              }`}
            >
              <div className="relative w-full h-full">
                <Image
                  src={img}
                  alt={`Thumbnail ${idx + 1}`}
                  fill
                  className="object-contain"
                />
              </div>
            </button>
          ))}

          {/* 360° View Thumbnail */}
          {has360 && media360SlideIndex !== -1 && (
            <button
              type="button"
              onClick={() => goToSlide(media360SlideIndex)}
              className={`relative w-14 h-14 sm:w-16 sm:h-16 shrink-0 rounded-xl overflow-hidden transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                currentIndex === media360SlideIndex
                  ? "bg-slate-900 border-2 border-[#2563EB] shadow-xs ring-2 ring-blue-500/20"
                  : "bg-slate-900 border border-slate-800 hover:border-slate-700"
              }`}
            >
              <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full border border-white/40 flex items-center justify-center">
                <RotateCcw className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#2563EB]" />
              </div>
              <span className="text-[8px] sm:text-[9px] font-bold text-white tracking-tight">
                360° View
              </span>
            </button>
          )}

          {/* Video Thumbnail */}
          {hasVideo && videoSlideIndex !== -1 && (
            <button
              type="button"
              onClick={() => goToSlide(videoSlideIndex)}
              className={`relative w-14 h-14 sm:w-16 sm:h-16 shrink-0 rounded-xl overflow-hidden transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                currentIndex === videoSlideIndex
                  ? "bg-slate-900 border-2 border-[#2563EB] shadow-xs ring-2 ring-blue-500/20"
                  : "bg-slate-900 border border-slate-800 hover:border-slate-700"
              }`}
            >
              <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full border border-white/40 flex items-center justify-center">
                <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-white text-white translate-x-0.5" />
              </div>
              <span className="text-[8px] sm:text-[9px] font-bold text-white tracking-tight">
                Video
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
