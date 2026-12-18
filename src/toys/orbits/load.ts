"use client";

// The live part's loader. It must live in a client file: a server module
// cannot hand a function to the browser.
// three.js comes with Live, so it loads only here, when the toy is in view.
export const live = () => import("./Live");
