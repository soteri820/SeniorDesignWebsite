# Front Wing: 2026 Team 5 Senior Design

Companion site for the City College Formula Racing front wing (ME473 Senior Design, 2026).
A scroll-driven 3D walkthrough of the design evolution, the CFD behind each change, and the build.

## Run locally

```sh
npm install
npm run dev        # http://localhost:5173
```

## Build and deploy (fly.io)

```sh
npm run build      # static site -> dist/
fly deploy         # nginx serves dist/ (see Dockerfile, fly.toml)
```

## Where things live

- `src/content.ts`: all copy, dates and media references
- `src/wake/`: the page (`Wake.tsx`), the 3D scene and its scroll keyframes
- `src/three/WingModel.tsx`: loads `public/models/wing.glb` (exported from SolidWorks)
- `tools/`: media prep and STL to GLB conversion scripts
