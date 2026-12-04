// Only the Sentry pieces reportError.js uses. Importing these by name (not the
// whole package) lets the build drop replay, feedback and tracing, which this
// app doesn't turn on. Loaded on demand by startMonitoring().
export { init, captureException, withScope } from '@sentry/react'
