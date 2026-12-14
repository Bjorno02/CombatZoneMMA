import { useCallback, useEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "framer-motion";
import { ArrowRight, ChevronDown, Gift, X } from "lucide-react";
import { useLocation } from "wouter";
import { TICKETMASTER_EVENT_URL } from "@/lib/constants";

/**
 * Holiday gift guide — a one-time popup on the home page.
 *
 * The four promo cards sit in a stacked deck. Scrolling inside the popup
 * peels the top card away to reveal the next one, and the button underneath
 * follows whichever card is on top.
 *
 * To retire it, raise CAMPAIGN_END or remove <HolidayGiftGuide /> from home.tsx.
 * To show it again to people who already saw it, change SEEN_KEY.
 */

// The popup and the reopen button stop appearing after this moment.
const CAMPAIGN_END = new Date("2027-01-01T00:00:00-05:00").getTime();
const SEEN_KEY = "cz-holiday-gift-guide-2026-seen";
const AUTO_OPEN_DELAY_MS = 1500;

interface Slide {
  image: string;
  alt: string;
  title: string;
  blurb: string;
  cta: string;
  /** Internal route. */
  to?: string;
  /** External link, opened in a new tab. */
  href?: string;
}

const SLIDES: Slide[] = [
  {
    image: "/images/holiday/gift-card.jpg",
    alt: "Give the gift of Combat Zone — the perfect present for everyone on your holiday list",
    title: "Give the Gift of Combat Zone",
    blurb: "The perfect present for everyone on your holiday list.",
    cta: "See the Gift Guide",
  },
  {
    image: "/images/holiday/gear.jpg",
    alt: "Combat Zone gear — beanies, hoodies and tees for her and for him",
    title: "Combat Zone Gear",
    blurb: "Beanies, hoodies and tees. For her, for him.",
    cta: "Shop the Store",
    to: "/shop",
  },
  {
    image: "/images/holiday/tickets.jpg",
    alt: "CZ 95 event tickets — February 20 at SNHU Arena, Manchester, NH",
    title: "CZ 95 Event Tickets",
    blurb: "February 20 at SNHU Arena. Doors 4PM, fights 5PM.",
    cta: "Get Tickets",
    href: TICKETMASTER_EVENT_URL,
  },
  {
    image: "/images/holiday/vip.jpg",
    alt: "VIP ticket upgrade — a great addition to CZ tickets",
    title: "VIP Ticket Upgrade",
    blurb: "Lounge seating and hospitality. A great addition to CZ tickets.",
    cta: "Learn More",
    to: "/vip",
  },
];

const LAST = SLIDES.length - 1;

function campaignActive() {
  return Date.now() < CAMPAIGN_END;
}

function hasSeen() {
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    // Storage blocked (private mode etc.) — don't nag on every visit.
    return true;
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* ignore */
  }
}

interface DeckCardProps {
  slide: Slide;
  index: number;
  /** Scroll position measured in cards: 0 = first card on top, 1 = second… */
  position: MotionValue<number>;
  reducedMotion: boolean;
  isActive: boolean;
  onActivate: () => void;
}

function DeckCard({ slide, index, position, reducedMotion, isActive, onActivate }: DeckCardProps) {
  // Cards alternate which side they fly off to.
  const side = index % 2 === 0 ? -1 : 1;

  const transform = useTransform(position, (p) => {
    if (reducedMotion) return "none";
    const d = index - p;
    if (d >= 0) {
      // Waiting in the stack: tucked slightly lower, smaller and askew.
      const depth = Math.min(d, 3);
      return `translate3d(0, ${depth * 12}px, 0) rotate(${Math.min(d, 1) * side * -4}deg) scale(${1 - depth * 0.04})`;
    }
    // Being peeled away.
    const t = Math.min(-d, 1);
    return `translate3d(${side * t * 45}%, ${-t * 110}%, 0) rotate(${side * t * 16}deg) scale(1)`;
  });

  const opacity = useTransform(position, (p) => {
    const d = index - p;
    if (reducedMotion) return Math.max(0, 1 - Math.abs(d));
    if (d >= 0) return d > 2.5 ? 0 : 1;
    const t = Math.min(-d, 1);
    return t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.45);
  });

  return (
    <motion.button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onActivate();
      }}
      tabIndex={isActive ? 0 : -1}
      aria-hidden={!isActive}
      aria-label={`${slide.title} — ${slide.cta}`}
      className="absolute inset-0 block overflow-hidden rounded-xl bg-white shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)] ring-1 ring-white/20 will-change-transform focus:outline-none focus-visible:ring-4 focus-visible:ring-white"
      style={{
        transform,
        opacity,
        zIndex: SLIDES.length - index,
        pointerEvents: isActive ? "auto" : "none",
      }}
    >
      <img
        src={slide.image}
        alt={slide.alt}
        draggable={false}
        loading={index === 0 ? "eager" : "lazy"}
        className="h-full w-full select-none object-cover"
      />
    </motion.button>
  );
}

function GiftGuideDeck({ onClose }: { onClose: () => void }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [, navigate] = useLocation();
  const reducedMotion = useReducedMotion() ?? false;

  const { scrollYProgress } = useScroll({ container: scrollRef });
  const position = useTransform(scrollYProgress, (v) => v * LAST);

  useMotionValueEvent(position, "change", (v) => {
    setActive(Math.max(0, Math.min(LAST, Math.round(v))));
  });

  // Deck leans toward the pointer.
  const tiltX = useSpring(useMotionValue(0), { stiffness: 150, damping: 18 });
  const tiltY = useSpring(useMotionValue(0), { stiffness: 150, damping: 18 });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || e.pointerType !== "mouse") return;
    const { innerWidth, innerHeight } = window;
    tiltY.set((e.clientX / innerWidth - 0.5) * 14);
    tiltX.set(-(e.clientY / innerHeight - 0.5) * 10);
  };

  const goTo = useCallback(
    (index: number) => {
      const el = scrollRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(LAST, index));
      el.scrollTo({ top: clamped * el.clientHeight, behavior: reducedMotion ? "auto" : "smooth" });
    },
    [reducedMotion]
  );

  const activate = useCallback(
    (index: number) => {
      const slide = SLIDES[index];
      if (!slide) return;
      if (slide.to) {
        onClose();
        navigate(slide.to);
      } else if (slide.href) {
        window.open(slide.href, "_blank", "noopener,noreferrer");
      } else {
        goTo(index + 1);
      }
    },
    [goTo, navigate, onClose]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === "PageDown") {
      e.preventDefault();
      goTo(active + 1);
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "PageUp") {
      e.preventDefault();
      goTo(active - 1);
    }
  };

  const slide = SLIDES[active] ?? SLIDES[0]!;

  return (
    <div
      ref={scrollRef}
      onKeyDown={handleKeyDown}
      className="absolute inset-0 snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {/* Tall track: one screen of scroll per card. */}
      <div className="relative" style={{ height: `${SLIDES.length * 100}%` }}>
        {SLIDES.map((s, i) => (
          <div
            key={s.image}
            aria-hidden
            className="pointer-events-none absolute left-0 h-px w-px snap-start"
            style={{ top: `${(i * 100) / SLIDES.length}%` }}
          />
        ))}

        {/* Pinned stage */}
        <div
          className="sticky top-0 flex flex-col items-center justify-center gap-5 px-4 pb-6 pt-14"
          style={{ height: `${100 / SLIDES.length}%` }}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => {
            tiltX.set(0);
            tiltY.set(0);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div className="pointer-events-none flex items-center gap-2 text-xs font-bold uppercase tracking-[0.25em] text-white/80">
            <Gift size={14} className="text-primary" />
            Holiday Gift Guide
          </div>

          <div className="pb-6" style={{ perspective: 1200 }}>
            <motion.div
              className="relative aspect-[3/4]"
              style={{
                width: "min(84vw, calc(min(58dvh, 600px) * 0.75))",
                rotateX: tiltX,
                rotateY: tiltY,
              }}
            >
              {SLIDES.map((s, i) => (
                <DeckCard
                  key={s.image}
                  slide={s}
                  index={i}
                  position={position}
                  reducedMotion={reducedMotion}
                  isActive={i === active}
                  onActivate={() => activate(i)}
                />
              ))}
            </motion.div>
          </div>

          <div className="flex w-full max-w-sm flex-col items-center gap-4 text-center">
            <motion.div
              key={active}
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="flex w-full flex-col items-center gap-3"
            >
              <p className="text-sm text-white/70">{slide.blurb}</p>
              <button
                type="button"
                onClick={() => activate(active)}
                className="group inline-flex h-12 w-full items-center justify-center gap-2 rounded-md bg-primary px-6 text-sm font-bold uppercase tracking-wider text-white transition-colors hover:bg-primary/90 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/60"
              >
                {slide.cta}
                {active === 0 ? (
                  <ChevronDown size={18} className="animate-bounce" />
                ) : (
                  <ArrowRight
                    size={18}
                    className="transition-transform group-hover:translate-x-1"
                  />
                )}
              </button>
            </motion.div>

            <div className="flex items-center gap-2" role="tablist" aria-label="Gift guide cards">
              {SLIDES.map((s, i) => (
                <button
                  key={s.image}
                  type="button"
                  role="tab"
                  aria-selected={i === active}
                  aria-label={s.title}
                  onClick={() => goTo(i)}
                  className={`h-2 rounded-full transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    i === active ? "w-8 bg-primary" : "w-2 bg-white/30 hover:bg-white/60"
                  }`}
                />
              ))}
            </div>

            <p
              className={`text-[11px] uppercase tracking-[0.2em] text-white/40 transition-opacity ${
                active === 0 ? "opacity-100" : "opacity-0"
              }`}
            >
              Scroll to unwrap
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HolidayGiftGuide() {
  const [open, setOpen] = useState(false);
  const [inSeason] = useState(campaignActive);

  // First visit only: open on its own after a short beat.
  useEffect(() => {
    if (!inSeason || hasSeen()) return;
    const timer = window.setTimeout(() => setOpen(true), AUTO_OPEN_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [inSeason]);

  useEffect(() => {
    if (open) markSeen();
  }, [open]);

  const close = useCallback(() => setOpen(false), []);

  if (!inSeason) return null;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      {/* Lets anyone bring the guide back after the one-time popup. */}
      <DialogPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label="Open the holiday gift guide"
          className="fixed bottom-5 left-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-white shadow-lg shadow-black/40 ring-2 ring-white/20 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/60"
        >
          <Gift size={22} />
        </button>
      </DialogPrimitive.Trigger>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <DialogPrimitive.Title className="sr-only">
            Combat Zone holiday gift guide
          </DialogPrimitive.Title>

          <GiftGuideDeck onClose={close} />

          <DialogPrimitive.Close
            aria-label="Close gift guide"
            className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/25 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/60"
          >
            <X size={20} />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
