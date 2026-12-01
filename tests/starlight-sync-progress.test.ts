import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StarlightSyncProgress } from "../components/starlight-loading";

describe("StarlightSyncProgress presentation", () => {
  it("shows only a compact home status and keeps real phase semantics", () => {
    const html = renderToStaticMarkup(createElement(StarlightSyncProgress, { phase: "fetching" }));
    expect(html).toContain("starlight-sync-home");
    expect(html).toContain("기록 동기화 중</strong>");
    expect(html).toContain('<span class="sr-only">클라우드 기록을 가져오고 있어요</span>');
    expect(html).toContain('role="status" aria-live="polite" aria-atomic="true"');
    expect(html).toContain('role="progressbar" aria-label="클라우드 기록을 가져오고 있어요"');
    expect(html).not.toContain("aria-valuenow");
    expect(html).not.toContain("기록 가능");
    expect(html).not.toContain("동기화하는 동안에도");
    expect(html).not.toContain("<p>");
    expect(html).not.toContain("<small>");
  });

  it("preserves the visible phase in data management", () => {
    const html = renderToStaticMarkup(createElement(StarlightSyncProgress, {
      phase: "saving",
      inRecords: true,
    }));
    expect(html).toContain("starlight-sync-in-records");
    expect(html).toContain("<p>이 기기에 기록을 저장하고 있어요</p>");
    expect(html).toContain('role="progressbar" aria-label="이 기기에 기록을 저장하고 있어요"');
    expect(html).not.toContain("starlight-sync-home");
    expect(html).not.toContain("sr-only");
    expect(html).not.toContain("aria-valuenow");
  });
});
