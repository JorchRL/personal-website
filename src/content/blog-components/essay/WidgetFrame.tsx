"use client";

// One of a project's widgets (one concept demo in one HTML file, from its
// docs/briefs/widgets/, copied to public/blog/<post>/widgets/), in a sandboxed
// frame that takes the height the widget reports. Loaded lazily; its caption
// is in the HTML either way.

import { useEffect, useRef, useState } from "react";

export default function WidgetFrame({
  post,
  name,
  height,
  title,
}: {
  post: string;
  name: string;
  height: number;
  title: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState(height);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const data = event.data as { type?: string; height?: number };
      if (data?.type === "concept:height" && typeof data.height === "number") setSize(data.height);
    };
    addEventListener("message", onMessage);
    // Only now: a widget says its height once, and one already loaded by the
    // time this listens would never be heard.
    if (frame.current) frame.current.src = `/blog/${post}/widgets/${name}.html#theme=print`;
    return () => removeEventListener("message", onMessage);
  }, [post, name]);
  return (
    <iframe
      ref={frame}
      className="essay-widget-frame"
      sandbox="allow-scripts"
      title={title}
      loading="lazy"
      style={{ height: size }}
    />
  );
}
