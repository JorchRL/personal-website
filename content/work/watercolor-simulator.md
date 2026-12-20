---
title: Watercolor simulator
role: "Tech lead, with AI coding agents"
period: "2026–now"
stack:
  - TypeScript
  - WebGPU
  - WGSL
  - Vite
  - Vitest
description: "A watercolor simulator that runs in the browser: real brush, water and pigment dynamics on the GPU, behind an API that many clients can use. In progress."
order: 7
team: Solo, with AI coding agents
essay: watercolor-on-the-gpu
links:
  - label: Try it in a new tab
    href: /apps/watercolor
figure:
  src: /work/watercolor-simulator/core.svg
  alt: "A diagram of the watercolor simulator. At the top, its clients: the painting app, painted by hand, the essay's scripted scenes, and the game, next, on the same API. In the core, on the GPU: the paper, where solvers step the fields, and beside it the brush, whose bristles touch the paper and trade water with it. At the bottom, the fields, as data: water, pigment, gum and the paper's grain. Each solver has a CPU twin, and the physics tests run on it."
  width: 1200
  height: 630
---
