/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {
    // Use directory of this config file so app is always found (src/app)
    root: __dirname,
  },
  // Standalone output for the production Docker image: bundles a minimal
  // server + only the node_modules actually needed at runtime.
  output: "standalone",
};

module.exports = nextConfig;
