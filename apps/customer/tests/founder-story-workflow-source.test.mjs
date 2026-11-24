import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sourceRoot = new URL('../src/', import.meta.url);
const connect = readFileSync(new URL('v8/connect/ConnectHomeV2.jsx', sourceRoot), 'utf8');
const workflow = readFileSync(new URL('v8/founder-flow/FounderStoryWorkflow.jsx', sourceRoot), 'utf8');
const story = readFileSync(new URL('v8/connect/StoryCreateV2.jsx', sourceRoot), 'utf8');

test('Quick Send hands private audience version and idempotency state to the existing Story editor', () => {
  assert.match(connect, /onEditStory=\{\(media, storyState = \{\}\) => setView\(\{ kind: "story-create"[\s\S]*initialAudience: storyState\.audience[\s\S]*initialAudienceList: storyState\.audienceList[\s\S]*initialPublishRequestKey: storyState\.clientRequestKey \|\| storyState\.requestKey/);
  assert.match(connect, /renderAudienceManager=\{\(props\) => <StoryAudienceManager api=\{api\} sessionScope=\{sessionScope\} selectedCode=\{props\.selectedCode\}/);
  assert.match(connect, /audience_list_code, audience_list_version, client_request_key/);
  assert.match(connect, /const selectedAudience = audienceList \|\| \(audience_list_code/);
  assert.match(connect, /return \{ \.\.\.result, ok: true, message: "HOWDI confirmed the share\." \}/);
  assert.match(connect, /initialAudience=\{view\.initialAudience \|\| null\}/);
  assert.match(connect, /initialAudienceList=\{view\.initialAudienceList \|\| null\}/);
  assert.match(connect, /initialPublishRequestKey=\{view\.initialPublishRequestKey \|\| ""\}/);
  assert.match(workflow, /if \(!publishRequestKey\.current\) publishRequestKey\.current = newPublishRequestKey\(\)/);
  assert.match(workflow, /payload\.client_request_key = publishRequestKey\.current/);
  assert.match(workflow, /payload\.audience_list_code = selected\.code/);
  assert.match(workflow, /payload\.audience_list_version = selected\.version/);
  assert.match(workflow, /audience_summary/);
  assert.match(workflow, /audienceListDto\(suppliedAudienceList\)/);
  assert.match(workflow, /This Story will not be made public/);
});

test('Quick Send uses stable authorized recipient IDs and delegates the audience panel to the host', () => {
  assert.match(workflow, /const recipientKey = \(item, destination\)/);
  assert.match(workflow, /to\.find\(item => recipientKey\(item, destination\) === recipient\)/);
  assert.match(workflow, /renderAudienceManager\(audienceManagerProps\)/);
  assert.match(workflow, /audienceManagerState === "error"/);
  assert.match(connect, /body\.audience_list_code = selectedAudience\.code/);
  assert.match(connect, /body\.client_request_key = publishRequestKey/);
  assert.match(connect, /audienceListSummary: audienceList \|\| null/);
});

test('Story editor rejects a missing or unsupported private audience instead of publishing publicly', () => {
  assert.match(story, /if \(!initialAudience \|\| !sessionScope\.isCurrent\(\)\) return/);
  assert.match(story, /The selected private audience could not be restored[\s\S]*this Story will not be made public/);
  assert.match(story, /Choose a saved private audience again before sharing\. This Story will not be made public/);
  assert.match(workflow, /Number\.isSafeInteger\(version\) \|\| version < 1/);
  assert.match(workflow, /audienceListDto\(audienceList\)/);
  assert.match(workflow, /this Story will not be made public/);
  assert.match(story, /initialMedia\.file instanceof Blob/);
  assert.match(story, /!sessionScope\.isCurrent\(\)/);
});
