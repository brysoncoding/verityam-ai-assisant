import Markdown from "react-markdown";
import highlight from "rehype-highlight";
import { toString } from "hast-util-to-string";
import "highlight.js/styles/github-dark.css";
import styles from "../account/account.module.css";
import library from "./library.module.css";

export default function ReplyMarkdown({ content, copy }: { content: string; copy: (value: string) => void }) {
  return <div className={library.markdown}>
    <Markdown skipHtml rehypePlugins={[highlight]} components={{
      a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
      img: ({ alt }) => <span>{alt ? `[Image: ${alt}]` : "[Image]"}</span>,
      pre: ({ node, children }) => <div className={library.codeBlock}>
        {node && <button type="button" className={styles.textLink} onClick={() => copy(toString(node))}>Copy code</button>}
        <pre>{children}</pre>
      </div>,
    }}>{content}</Markdown>
  </div>;
}
