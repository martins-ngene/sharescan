// Extends app.json. google-services.json is gitignored, so EAS cloud builds get
// it from the GOOGLE_SERVICES_JSON file env var (eas env); local builds use the
// copy in the repo root.
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? config.android.googleServicesFile,
  },
})
