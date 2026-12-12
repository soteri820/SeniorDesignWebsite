# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Course graders and faculty (ME473).** They have already read the written report and come to the site for what a report can't hold: how the design evolved, CFD results alongside each change, manufacturing photos, and real 3D geometry they can handle themselves. They read with engineering literacy and check the claims.
- **Recruiters and portfolio viewers.** They skim to judge the team's engineering judgment and hands-on build ability. They need the story and the strongest evidence quickly, with depth available if they want it.

## Product Purpose

A companion site to the senior design report for a multi-element front wing (front spoiler) for an FSAE race car. It covers what a static PDF can't:

1. **Design evolution:** from 2D airfoil selection through to the final three-element wing, paired with the CFD result that drove each decision.
2. **Manufacturing:** how the wing was actually built, shown step by step with the team's photos.
3. **Final assembly in 3D:** an exploded view with a slider that opens and closes it, and a rotatable model.

It succeeds when a grader comes away with the reasoning behind each design change, and a recruiter comes away seeing real engineering and real fabrication.

## Positioning

The site shows the full trail from simulation to hardware: each geometry change is tied to the flow result that caused it, then to the physical part the team built.

## Operating Context

- Viewed on desktop (grading, portfolio review), sometimes on a phone from a shared link.
- Source material lives in `CONTEXT/` and is not served directly; only curated, optimized copies go to `public/`.

## Capabilities and Constraints

- **Stack:** the existing Vite + React 19 + TypeScript project, with @react-three/fiber, drei, three and framer-motion already installed.
- **Deployment:** a fully static build (`vite build` → `dist/`), likely deployed on fly.io behind a small static file server. No backend, no runtime API calls, no CDN-loaded assets. Everything ships from `dist/`.
- **3D model pipeline:** SolidWorks 2026 (installed locally) is driven headlessly to export the final assembly as STL. `tools/stl_to_glb.py` then packs the parts into `public/models/wing.glb`: 55 named parts, about 1 MB. The export only has the outer-section ribs on one side; the site mirrors those 6, so the model shows 61 parts.
- **3D geometry:** the user will export the final assembly (SD_Assem_12_1) from SolidWorks as one STL/GLB per part. The exploded view and rotatable view use that real geometry. Until those files arrive, a placeholder stands in and is clearly swappable.
- **Project name:** "2026 Team 5 Senior Design Project: City College Formula Racing, Front Wing". The team is Team 5 (2026). The car belongs to City College Formula Racing (the FSAE club).
- **Individual team member names:** *open.* Not yet provided; don't invent them.

## Evidence on Hand

- **CFD:** `CONTEXT/CFD Images/`, 24 images staged A–G in design order, with captions and confidence notes in `CFD_notes.md`. Stage E (wheel spin) images are missing. The stage letters are inferred.
- **CAD evolution:** `CONTEXT/solidworks_iterations.md`, 12 dated iterations from March to November 2026. CAD screenshots are in `CONTEXT/RinUploads/` (6_1 freeform, 9_20 initial exploded view, 10_27 wireframe, shell cutaway and dowels, 10_31 revision, and the 11/22 final screenshots).
- **Assembly videos:** `CONTEXT/FinalAssemblyVids/SD_Assem_10_31_ISO.mp4` and `SD_Assem_FRONT_10_31.mp4`.
- **Manufacturing photos:** `CONTEXT/iOSUploads/` and `CONTEXT/RinUploads/`, with captions in `CONTEXT/sorter_state.json`. The process covered:
  - 3D-printed elements, all in PETG (confirmed by the user), including failed test prints;
  - waterjet-cut aluminum ribs;
  - threaded aluminum rods ("kebab" assembly), with elements compacted in a vise while the JB Weld cured;
  - fiberglass wet layup in the fume hood;
  - a last-minute replacement endplate.
- **Key numbers (from the decks and meeting notes):**
  - E423 main element, 305 mm chord, later 355 mm.
  - S1223 secondary element at 15°.
  - S1223 tertiary element at 45°, 100 mm chord.
  - 1372 mm span, 5 mm endplates.
  - FEA (sectioned half wing, no skin): 52.8 MPa peak von Mises stress, local to a rod hole in the fixed inner wall; 3.3 mm maximum deflection at the endplate. The May 18 one-body study gave 30 MPa and 7 mm.
  - **Downforce: publish 215 N** (the conservative figure from the deck, confirmed by the user). The 251.2 N figure in the meeting notes is not published. The wheel-spin figure is garbled in the PDF; don't publish it.
- **Not to publish:** the wrap-material decision matrix (context only), and reference images from other teams' cars.
- **Absent, do not fabricate:** track test data, wind-tunnel results, team bios, quotes.

## Product Principles

1. **Evidence beside every claim.** A design change appears next to the simulation or photo that justifies it.
2. **Show the real thing.** Real geometry, real photos and real CFD come before illustration or decoration.
3. **Honest about uncertainty.** Inferred dates, staging and figures are labeled; conflicting numbers are not presented as settled.
4. **Depth on demand.** The story reads in a skim, and the full detail (all CFD frames, all build steps) is one interaction away.
