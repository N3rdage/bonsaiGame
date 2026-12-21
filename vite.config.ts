import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';
import { commitUrl, formatBuildVersion, UNKNOWN_COMMIT } from './src/buildVersion.ts';

/** `git <args>` trimmed, or undefined where git or the repository is unavailable. */
function git(args: string[]): string | undefined {
  try {
    const out = execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out === '' ? undefined : out;
  } catch {
    return undefined;
  }
}

// The version depends only on the commit and the CI run, never on when the build ran.
const commit = process.env.GITHUB_SHA ?? git(['rev-parse', 'HEAD']) ?? UNKNOWN_COMMIT;
const commitDate = git(['log', '-1', '--format=%cI']) ?? '';

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(formatBuildVersion(commitDate, process.env.GITHUB_RUN_NUMBER)),
    __APP_COMMIT__: JSON.stringify(commit),
    __APP_COMMIT_URL__: JSON.stringify(commitUrl(commit)),
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Bonsai Greenhouse',
        short_name: 'Bonsai',
        description: 'A cozy bonsai-growing sim.',
        // The Inked surround (SURROUND in src/scenes/textStyle.ts), as the page behind the canvas.
        theme_color: '#3e3632',
        background_color: '#3e3632',
        display: 'standalone',
        // Phones run landscape only (src/platform/orientation.ts); the installed app opens that way.
        orientation: 'landscape',
        start_url: '/',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // woff2: the self-hosted UI font (src/scenes/textStyle.ts), so text draws in it offline.
        // wav: the sound effects (public/assets/audio), so the game sounds the same offline.
        // glb: the player's 3D body and its clips (src/world3d/player, imported as hashed assets), so the 3D world has its player offline.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2,wav,glb}'],
        // Phaser alone is over a megabyte; the default 2 MB cap would silently skip it.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // Babylon's glTF loader, texture loaders and material classes pull in lazy chunks the game
        // never fetches: the GLBs load with skipMaterials, every texture is a PNG, and no PBR or
        // OpenPBR material is made. Measured by recording the 3D world's script requests
        // (shed plus the rooms built ahead). Precaching them only costs install bytes.
        globIgnores: [
          '**/assets/{pbr,openpbr}*.js',
          '**/assets/{basis,dds,env,exr,hdr,ies,ktx,tga}TextureLoader-*.js',
          '**/assets/{animationGroup,glTFLoaderAnimation}.pure-*.js',
          '**/assets/{brdfTextureTools,cubemapToSphericalPolynomial,dumpTools.pure,textureProcessor}*.js',
        ],
        // Only a file Vite named with a content hash may skip its revision. The plugin's default
        // skips everything under assets/, which is also where public/assets/ lands: the sprite
        // sheets and sounds keep their names when their content changes, and with no revision a
        // returning device keeps the copies its first visit cached, under new code that expects
        // new frame sizes. e2e/smoke.spec.ts checks the built worker.
        // Sign-in and the save API belong to the host, never to the app shell's navigation fallback.
        navigateFallbackDenylist: [/^\/\.auth\//, /^\/api\//],
        dontCacheBustURLsMatching: /^assets\/[^/]+-[A-Za-z0-9_-]{8}\.[a-z0-9]+(\.map)?$/,
      },
    }),
  ],
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 2000,
    // A model file is fetched (renderer.ts), and the page's connect-src does not allow data: URLs,
    // so the small ones must not be inlined; everything else keeps Vite's 4 kB default.
    assetsInlineLimit: (file, content) => (file.endsWith('.glb') ? false : content.length < 4096),
    rolldownOptions: {
      output: {
        // Phaser changes rarely; keeping it in its own chunk lets browsers cache it across app updates.
        codeSplitting: {
          groups: [
            { name: 'phaser', test: 'node_modules/phaser/' },
            // Three.js likewise changes rarely and gets its own cacheable chunk.
            { name: 'three', test: 'node_modules/three/' },
          ],
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'api/src/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/main.ts', 'src/scenes/**', 'src/viewer/TreeViewer.ts'],
    },
  },
});
