/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    // Locked (not under extend), so Tailwind's stock sizes and radii don't
    // exist: text-sm, rounded-xl and friends no longer compile.
    // src/designSystem.test.js fails if one is written anyway.
    //
    // The type scale: seven steps, nothing under 11px. Not text-[Npx].
    // Relate style (2026-12-11): body text never under 14px; headings tight
    // (negative tracking grows with size).
    fontSize: {
      micro: '11px', // uppercase badges and tags only
      caption: '12px', // timestamps, footnotes, axis labels
      body: '14px', // lists, tables, card body
      ui: '15px', // controls, emphasized body, subtitles
      lead: ['18px', { letterSpacing: '-0.01em' }], // card stat values, section heads
      title: ['24px', { letterSpacing: '-0.02em' }], // page titles (phone), big stats
      display: ['32px', { letterSpacing: '-0.03em' }], // page titles (desktop)
    },
    // Three radii: md for chips, tags and inner rows, lg for controls and
    // inputs, card for cards. mark is for data marks only (chart bars, legend
    // swatches), full for buttons, pills, dots and avatars.
    borderRadius: {
      none: '0',
      mark: '2px',
      md: '8px',
      lg: '12px',
      card: '16px',
      full: '9999px',
    },
    extend: {
      // Keep in step with the :root tokens in src/index.css.
      colors: {
        bg: '#F5F7FE',
        panel: '#FFFFFF',
        panel2: '#F6F8FC',
        hoverbg: '#EFF3F9',
        line: '#E2E8F0',
        line2: '#D3DAE5',
        muted: '#374151',
        dim: '#6B7280',
        chrome: '#145AFF',
        ink2: '#374151', // secondary button and control text
        heading: '#020520',
        wash: '#F0F4FE',
        link: '#145AFF',
        night: { DEFAULT: '#0A0E27', raised: '#1C2242', line: '#2A3155', edge: '#3A4268', text: '#E3E7F2', soft: '#B8C0D6', dim: '#8790AB' },
        pos: { bg: '#ECFDF3', ink: '#067647', line: '#ABEFC6' },
        neg: { bg: '#FEF3F2', ink: '#B42318', line: '#FECDCA' },
        warn: { bg: '#FFFAEB', ink: '#B54708', line: '#FEDF89' },
        mpg: { DEFAULT: '#26ABE0', ink: '#0E74A0', deep: '#E8F6FC' },
        bay: { DEFAULT: '#7CAD44', ink: '#4F7A22', deep: '#0B5E42', gold: '#B54708' },
      },
      // Card lift: a hairline glow for cards, a three-layer float for sheets,
      // menus and the side panel (Relate style). Values live in index.css.
      boxShadow: {
        card: 'var(--card-shadow)',
        float: 'var(--float-shadow)',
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
