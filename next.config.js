/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'raw.communitydragon.org' },
      { protocol: 'https', hostname: 'ddragon.leagueoflegends.com' },
    ],
  },
}
module.exports = nextConfig
