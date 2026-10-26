"use strict";

// Works chat is an in-app channel. Customer phone release remains governed by the
// booking consent record; chat messages must not become a bypass for sharing contact data.
const CONTACT_PATTERNS = [
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  /\b(?:https?:\/\/|www\.)\S+/i,
  /(?<!\d)\+?\d[\d\s().-]{6,}\d(?!\d)/,
];

function containsContactDetails(value) {
  const text = String(value || "");
  return CONTACT_PATTERNS.some((pattern) => pattern.test(text));
}

function messageForViewer(value) {
  const text = String(value || "");
  return containsContactDetails(text) ? "[Contact details hidden by HOWDI]" : text;
}

module.exports = { containsContactDetails, messageForViewer };
