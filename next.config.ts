import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  // anciennes adresses (refonte de la navigation du 14/11) : les liens et favoris continuent de marcher
  async redirects() {
    return [{ source: "/import", destination: "/ajouter/lot", permanent: false }];
  },
  // modules natifs du détourage local, chargés tels quels par Node
  serverExternalPackages: ["onnxruntime-node", "sharp"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // racine du projet fixée : un package-lock.json égaré plus haut (ex. dans le dossier de l'utilisateur)
    // ne doit pas être pris pour la racine, ni provoquer d'avertissement au démarrage
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
