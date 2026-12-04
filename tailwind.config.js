/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    // Locked (not under extend), so Tailwind's stock sizes and radii don't
    // exist: text-sm, rounded-xl and friends no longer compile.
    // src/designSystem.test.js fails if one is written anyway.
    //
    // The type scale: seven steps, nothing under 11px. Not text-[Npx].
    fontSize: {
      micro: '11px', // uppercase badges and tags only
      caption: '12px', // timestamps, footnotes, axis labels
      body: '13px', // lists, tables, card body
      ui: '14px', // controls, emphasized body, subtitles
      lead: '17px', // card stat values, section heads
      title: '24px', // page titles (phone), big stats
      display: '32px', // page titles (desktop)
    },
    // Three radii: md for chips and tags, lg for controls, card for cards.
    // mark is for data marks only (chart bars, legend swatches), full for
    // pills, dots and avatars.
    borderRadius: {
      none: '0',
      mark: '2px',
      md: '6px',
      lg: '10px',
      card: '16px',
      full: '9999px',
    },
    extend: {
      // Keep in step with the :root tokens in src/index.css.
      colors: {
        bg: '#FFFFFF',
        panel: '#FFFFFF',
        panel2: '#F8F9FB',
        hoverbg: '#F2F4F7',
        line: '#EAECF0',
        line2: '#DDE1E7',
        muted: '#475467',
        dim: '#667085',
        chrome: '#1F2A5C',
        ink2: '#344054', // secondary button and control text
        link: '#1D4ED8',
        night: { DEFAULT: '#14171F', raised: '#2B3140', line: '#3A4152', edge: '#4A5263', text: '#DDE1E8', soft: '#B9BFCC', dim: '#8E95A4' },
        pos: { bg: '#ECFDF3', ink: '#067647', line: '#ABEFC6' },
        neg: { bg: '#FEF3F2', ink: '#B42318', line: '#FECDCA' },
        warn: { bg: '#FFFAEB', ink: '#B54708', line: '#FEDF89' },
        mpg: { DEFAULT: '#26ABE0', ink: '#0E74A0', deep: '#E8F6FC' },
        bay: { DEFAULT: '#7CAD44', ink: '#4F7A22', deep: '#0B5E42', gold: '#B54708' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      // Layers, bottom to top. Overlays come from components/ui/Modal.jsx.
      zIndex: {
        nav: '30', // sticky phone bar, bottom tabs
        drawer: '40', // phone menu
        sheet: '50', // sheets and dialogs
        dialog: '60', // a confirm box over a sheet
        toast: '70', // toasts and reminders, above everything
      },
      // Motion: durations and easing live in index.css (--dur-*, --ease-*), so
      // prefers-reduced-motion can zero them in one place.
      transitionDuration: {
        fast: 'var(--dur-fast)',
        base: 'var(--dur-base)',
        slow: 'var(--dur-slow)',
      },
      transitionTimingFunction: {
        out: 'var(--ease-out)',
      },
    },
  },
  plugins: [],
}
