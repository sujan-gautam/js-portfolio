import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CommentSection } from "@/components/CommentSection";
import { feedAPI, type FeedPost } from "@/lib/adminData";
import { useAuth } from "@/context/AuthContext";

vi.mock("@/context/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/lib/adminData", () => ({ feedAPI: { addComment: vi.fn() }, settingsDB: { get: async () => null } }));
vi.mock("@/lib/feedUtils", () => ({ getVoterId: () => "visitor-1", timeAgo: () => "Just now" }));

const comments = [
  { id: "question", text: "A visitor question", author: "Anonymous", votersId: "visitor-1", createdAt: "2026-01-01T00:00:00Z", reactions: { heart: 0, fire: 0, laugh: 0 } },
  { id: "answer", text: "A saved answer", author: "Sujan Gautam", isAdmin: true, parentId: "question", createdAt: "2026-01-01T00:01:00Z", reactions: { heart: 0, fire: 0, laugh: 0 } },
];
const post = { id: "article", comments } as FeedPost;
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("lets an admin reply even when the visitor on that browser has already commented", async () => {
  vi.mocked(useAuth).mockReturnValue({ user: { id: "admin", name: "Sujan Gautam", role: "admin", email: "admin@example.test" }, loading: false, login: vi.fn(), logout: vi.fn() });
  vi.mocked(feedAPI.addComment).mockResolvedValue({ ...post, comments: [...post.comments] });
  const onChange = vi.fn();
  render(<CommentSection post={post} onCommentsChange={onChange} />);
  expect(screen.getByText("Sujan Gautam")).toBeVisible();
  fireEvent.click(screen.getAllByRole("button", { name: /^Reply$/ })[0]);
  const input = screen.getByRole("textbox", { name: "Reply to Anonymous" });
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: "A new answer" } });
  fireEvent.click(screen.getByRole("button", { name: "Post reply" }));
  await waitFor(() => expect(feedAPI.addComment).toHaveBeenCalledWith("article", "A new answer", undefined, "visitor-1", "question"));
  expect(onChange).toHaveBeenCalledWith(post.comments);
});

it("shows the saved admin name to signed-out visitors without exposing reply controls", () => {
  vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, login: vi.fn(), logout: vi.fn() });
  render(<CommentSection post={post} onCommentsChange={vi.fn()} />);
  expect(screen.getByText("Sujan Gautam")).toBeVisible();
  expect(screen.getByText("A saved answer")).toBeVisible();
  expect(screen.queryByRole("button", { name: /^Reply$/ })).not.toBeInTheDocument();
  expect(screen.getByText("You’ve already commented on this post.")).toBeVisible();
});
