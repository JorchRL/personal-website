// A widget as a figure: the frame (client) and its caption
// (in the HTML, all a reader without JavaScript gets).

import type { ReactNode } from "react";
import WidgetFrame from "./WidgetFrame";

type Props = { name: string; height: number; title: string; children?: ReactNode };

/** The Widget component of one post: its demos are in public/blog/<post>/widgets/. */
export function widgetsOf(post: string) {
  return function Widget({ name, height, title, children }: Props) {
    return (
      <figure className="essay-widget">
        <WidgetFrame post={post} name={name} height={height} title={title} />
        <figcaption className="mdx-cap">
          <b>{title}</b>
          {children}
        </figcaption>
      </figure>
    );
  };
}
