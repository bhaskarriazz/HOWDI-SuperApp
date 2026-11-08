import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LearnEarnExperience from "./LearnEarnExperience.jsx";
import * as learnEarnApi from "./learnEarnApi.js";

vi.mock("./learnEarnApi.js", async () => {
  const actual = await vi.importActual("./learnEarnApi.js");
  return {
    ...actual,
    loadLearningCatalog: vi.fn(),
    loadMyLearning: vi.fn(),
    loadLiveAvailability: vi.fn(),
    loadSkillPassport: vi.fn(),
    loadLearningOpportunities: vi.fn(),
    loadCourseDetails: vi.fn(),
    enrolInCourse: vi.fn(),
  };
});

describe("LearnEarnExperience", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("shows the empty catalog state when no courses are published", async () => {
    learnEarnApi.loadLearningCatalog.mockResolvedValue([]);

    render(<LearnEarnExperience />);

    expect(screen.getByText(/Loading courses/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("No courses found")).toBeInTheDocument();
    });

    expect(screen.getByText("Try another skill or clear your search.")).toBeInTheDocument();
  });

  it("renders an accessible error message when catalog loading fails", async () => {
    learnEarnApi.loadLearningCatalog.mockRejectedValue(new Error("Session expired"));

    render(<LearnEarnExperience />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Session expired");
    });
  });

  it("only sends a Bearer token when the learner session is active", () => {
    localStorage.setItem("howdiSessionToken", "abc123");

    expect(learnEarnApi.sessionHeaders()).toMatchObject({ Authorization: "Bearer abc123" });

    localStorage.clear();
    expect(learnEarnApi.sessionHeaders()).toEqual({});
  });
});