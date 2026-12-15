import { describe, expect, it } from "vitest";
import { htmlToText } from "./html";

describe("htmlToText", () => {
  it("returns an empty string for missing input", () => {
    expect(htmlToText(null)).toBe("");
    expect(htmlToText(undefined)).toBe("");
    expect(htmlToText("")).toBe("");
  });

  it("strips tags, scripts, styles and comments", () => {
    const html = [
      "<div>",
      "<h1>Week 3</h1>",
      "<p>Read <b>chapter 1</b> and <i>submit</i>.</p>",
      "<script>alert('xss')</script>",
      "<style>.a { color: red; }</style>",
      "<!-- hidden comment -->",
      "</div>",
    ].join("");
    expect(htmlToText(html)).toBe("Week 3\nRead chapter 1 and submit.");
  });

  it("turns <br>, paragraphs and list items into newlines and bullets", () => {
    expect(htmlToText("Line 1<br>Line 2<br/>Line 3")).toBe("Line 1\nLine 2\nLine 3");
    expect(htmlToText("<p>One</p><p>Two</p>")).toBe("One\nTwo");
    expect(htmlToText("<ul><li>First</li><li>Second</li></ul>")).toBe("• First\n• Second");
  });

  it("decodes common named and numeric entities", () => {
    const html =
      "<p>A &amp; B &lt; C &gt; D &quot;E&quot; &#39;F&#39;&nbsp;G &#65;&#x42; &hellip;</p>";
    expect(htmlToText(html)).toBe("A & B < C > D \"E\" 'F' G AB …");
  });

  it("collapses blank lines and trims whitespace", () => {
    const html = "<p>  First  </p>\n\n<div>   </div>\n\n<p>\n Second \n</p>";
    expect(htmlToText(html)).toBe("First\nSecond");
  });

  it("truncates long text with an ellipsis within maxLen", () => {
    const long = "a".repeat(50);
    const result = htmlToText(long, 10);
    expect(result).toBe(`${"a".repeat(9)}…`);
    expect(result.length).toBeLessThanOrEqual(10);
  });

  it("handles maxLen edge cases", () => {
    expect(htmlToText("short", 100)).toBe("short");
    expect(htmlToText("abc", 0)).toBe("");
    expect(htmlToText("abc", -5)).toBe("");
    expect(htmlToText("abc", 1)).toBe("…");
    expect(htmlToText("abc", 3)).toBe("abc");
    expect(htmlToText("abcd", 3)).toBe("ab…");
  });

  it("defaults to a 2000 character limit", () => {
    const result = htmlToText("x".repeat(2500));
    expect(result.length).toBe(2000);
    expect(result.endsWith("…")).toBe(true);
  });
});
