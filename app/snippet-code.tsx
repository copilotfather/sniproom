import { useMemo } from "react";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import go from "highlight.js/lib/languages/go";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";

const grammars = { bash, css, go, javascript, json, python, rust, sql, typescript, html: xml };
for (const [name, grammar] of Object.entries(grammars)) hljs.registerLanguage(name, grammar);

export function SnippetCode({ content, language }: { content: string; language: string }) {
  const highlighted = useMemo(() => hljs.getLanguage(language)
    ? hljs.highlight(content, { language, ignoreIllegals: true }).value
    : null, [content, language]);

  // Highlight.js escapes the source before adding its own span markup.
  return highlighted === null
    ? <code>{content}</code>
    : <code dangerouslySetInnerHTML={{ __html: highlighted }} />;
}

const parsers = { javascript: "babel", typescript: "typescript", json: "json", html: "html", css: "css" };
type Formattable = keyof typeof parsers;

export function canFormat(language: string): language is Formattable {
  return Object.hasOwn(parsers, language);
}

export async function formatSnippet(content: string, language: Formattable) {
  const { format } = await import("prettier/standalone");
  const plugins = language === "css"
    ? [await import("prettier/plugins/postcss")]
    : language === "html"
      ? [await import("prettier/plugins/html")]
      : await Promise.all([
        import("prettier/plugins/estree"),
        language === "typescript" ? import("prettier/plugins/typescript") : import("prettier/plugins/babel"),
      ]);

  return format(content, { parser: parsers[language], plugins, embeddedLanguageFormatting: "off" });
}
