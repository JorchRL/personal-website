"use client";

// The live part's loader. It must live in a client file: a server module
// cannot hand a function to the browser (see "How to add a widget" in CLAUDE.md).
export const live = () => import("./Live");
