import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sourceRoot = new URL('../src/', import.meta.url);
const connect = readFileSync(new URL('v8/connect/ConnectHomeV2.jsx', sourceRoot), 'utf8');
const workflow = readFileSync(new URL('v8/founder-flow/FounderStoryWorkflow.jsx', sourceRoot), 'utf8');
const story = readFileSync(new URL('v8/connect/StoryCreateV2.jsx', sourceRoot), 'utf8');

test('Quick Send hands its private audience and idempotency state to the existing Story editor', () => {
  assert.match(connect, /onEditStory=\{\(media, storyState = \{\}\) => setView\(\{ kind: "story-create"[\s\S]*initialAudience: storyState\.audience[\s\S]*initialAudienceList: storyState\.audienceList[\s\S]*initialPublishRequestKey: storyState\.requestKey/);
  assert.match(connect, /initialAudience=\{view\.initialAudience \|\| null\}/);
  assert.match(connect, /initialAudienceList=\{view\.initialAudienceList \|\| null\}/);
  assert.match(connect, /initialPublishRequestKey=\{view\.initialPublishRequestKey \|\| ""\}/);
  assert.match(workflow, /audience === "Named list" && !requestKey\.current[\s\S]*requestKey\.current = newRequestKey\(\)/);
});

test('Story editor rejects a missing or unsupported private audience instead of publishing publicly', () => {
  assert.match(story, /if \(!initialAudience \|\| !sessionScope\.isCurrent\(\)\) return/);
  assert.match(story, /The selected private audience could not be restored[\s\S]*this Story will not be made public/);
  assert.match(story, /Choose a saved private audience again before sharing\. This Story will not be made public/);
  assert.ok(workflow.includes('audienceList.version < 1'), 'Quick Send requires a valid saved-list version');
  assert.match(workflow, /this Story will not be made public/);
});
