import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_P07_SOCIAL_CONFIG } from '../data/p07SocialData.ts';
import {
  buildMasterP07SpecificationMarkdown,
  calculateSpatialVoiceAttenuation,
  estimateVoiceMouthToEarMs,
  validateP07SocialConfig,
} from './p07Logic.ts';
import { SocialHubManager } from '../server/p07SocialEngine.ts';

test('calculateSpatialVoiceAttenuation attenuates across solid room walls while walkie-talkie bypasses walls and alerts AI', () => {
  // Listener in main corridor (0, -7.2), speaker behind Room 101 concrete partition (-4.5, -5.2) -> wall occluded
  const occluded = calculateSpatialVoiceAttenuation(
    0,
    -7.2,
    -4.5,
    -5.2,
    false,
    INITIAL_P07_SOCIAL_CONFIG,
  );
  assert.equal(occluded.wallOccluded, true);
  assert.equal(occluded.channelMode, 'proximity_occluded');
  assert.equal(occluded.lowPassCutoffHz, 820);
  assert.ok(occluded.effectiveGain < 0.25);

  // Direct corridor line-of-sight at similar distance -> clearer & louder
  const clear = calculateSpatialVoiceAttenuation(
    0,
    -7.2,
    0,
    -11.8,
    false,
    INITIAL_P07_SOCIAL_CONFIG,
  );
  assert.equal(clear.wallOccluded, false);
  assert.equal(clear.channelMode, 'proximity_clear');
  assert.ok(clear.effectiveGain > occluded.effectiveGain);

  // Walkie-talkie PTT ignores distance & wall occlusion but broadcasts 62 dB to Monster AI
  const radio = calculateSpatialVoiceAttenuation(
    0,
    -2.0,
    -4.5,
    -25.0,
    true,
    INITIAL_P07_SOCIAL_CONFIG,
  );
  assert.equal(radio.channelMode, 'walkie_talkie');
  assert.equal(radio.effectiveGain, 0.92);
  assert.equal(radio.monsterAlertDb, 62);
});

test('estimateVoiceMouthToEarMs and validateP07SocialConfig verify <180ms target and 6/6 P07 gates', () => {
  const latencyMs = estimateVoiceMouthToEarMs('ap-south-1', 24);
  assert.ok(latencyMs > 80 && latencyMs < 160);

  const report = validateP07SocialConfig(INITIAL_P07_SOCIAL_CONFIG);
  assert.equal(report.ready, true);
  assert.equal(report.passedCount, 6);

  const md = buildMasterP07SpecificationMarkdown(
    INITIAL_P07_SOCIAL_CONFIG,
    calculateSpatialVoiceAttenuation(0, -5, 0, -10, false, INITIAL_P07_SOCIAL_CONFIG),
    0,
  );
  assert.match(md, /Phase P07 Social & Voice Specification/);
  assert.match(md, /6\/6/);
});

test('SocialHubManager enforces 4-player party cap, private room codes, and public matchmaking queue', () => {
  const hub = new SocialHubManager();
  assert.equal(hub.getSnapshot().party.members.length, 1);

  assert.equal(hub.inviteFriendToParty('usr_bravo_2').ok, true);
  assert.equal(hub.inviteFriendToParty('usr_charlie_3').ok, true);
  assert.equal(hub.inviteFriendToParty('usr_delta_4').ok, true);
  assert.equal(hub.getSnapshot().party.members.length, 4);

  // 5th member must be rejected by server-authoritative 4-player cap
  const fifth = hub.inviteFriendToParty('usr_echo_5');
  assert.equal(fifth.ok, false);
  assert.equal(fifth.error, 'PARTY_FULL_MAX_4');

  // Matchmaking assigns a live room code
  const mm = hub.joinMatchmakingQueue('eu-central-1', 'nightmare');
  assert.equal(mm.ok, true);
  assert.equal(hub.getSnapshot().matchmaking.queued, true);
  assert.ok(hub.getSnapshot().matchmaking.matchedRoomCode?.startsWith('WARD-'));
});

test('SocialHubManager rate-limits in-match reports and auto-enforces voice mute & matchmaking bans', () => {
  const hub = new SocialHubManager();

  // Self-reporting forbidden
  const selfRep = hub.submitModerationReport({
    reporterId: 'usr_alpha_1',
    targetId: 'usr_alpha_1',
    matchId: 'ASYLUM-01',
    category: 'voice_abuse',
    reason: 'test',
  });
  assert.equal(selfRep.ok, false);
  assert.equal(selfRep.error, 'SELF_REPORT_FORBIDDEN');

  // 2 voice_abuse reports trigger automated voice_mute
  const r1 = hub.submitModerationReport({
    reporterId: 'usr_alpha_1',
    targetId: 'usr_bravo_2',
    matchId: 'ASYLUM-01',
    category: 'voice_abuse',
    reason: 'Mic spam in corridor',
  });
  assert.equal(r1.ok, true);
  assert.equal(hub.isBanned('usr_bravo_2', 'voice_mute'), false);

  const r2 = hub.submitModerationReport({
    reporterId: 'usr_alpha_1',
    targetId: 'usr_bravo_2',
    matchId: 'ASYLUM-01',
    category: 'voice_abuse',
    reason: 'Repeated screaming on radio',
  });
  assert.equal(r2.ok, true);
  assert.equal(hub.isBanned('usr_bravo_2', 'voice_mute'), true);

  // 3rd report triggers matchmaking_ban
  const r3 = hub.submitModerationReport({
    reporterId: 'usr_alpha_1',
    targetId: 'usr_bravo_2',
    matchId: 'ASYLUM-01',
    category: 'griefing',
    reason: 'Blocking exit door',
  });
  assert.equal(r3.ok, true);
  assert.equal(hub.isBanned('usr_bravo_2', 'matchmaking_ban'), true);

  // 4th report in same match hits per-match rate limit
  const r4 = hub.submitModerationReport({
    reporterId: 'usr_alpha_1',
    targetId: 'usr_charlie_3',
    matchId: 'ASYLUM-01',
    category: 'harassment',
    reason: 'Spamming report button',
  });
  assert.equal(r4.ok, false);
  assert.equal(r4.error, 'REPORT_RATE_LIMIT_EXCEEDED');
});
