"use client";

// The live part's loader. It must live in a client file: a server module
// cannot hand a function to the browser.
export const live = () => import("./Live");
