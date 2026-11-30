// HOWDI Spark content handoffs: route only to a feature's existing owner.
// Availability must come from actual mounted screens and confirmed provider capabilities.
// This module cannot activate a missing service or publish content.
const FEATURES = Object.freeze({
  shopCatalog: Object.freeze({ owner: 'roles', screen: 'BZ04', requiresSignIn: true, capability: 'approvedVendor', label: 'Open Vendor Product Studio' }),
  learnTraining: Object.freeze({ owner: 'learn', screen: 'L01', requiresSignIn: false, capability: 'learnCourses', label: 'Open HOWDI Learn' }),
  sparkNews: Object.freeze({ owner: 'spark', screen: 'SP07', requiresSignIn: false, capability: 'sparkNewsMounted', label: 'Open Spark News' }),
  sparkKnowledge: Object.freeze({ owner: 'spark', screen: 'SP08', requiresSignIn: false, capability: 'sparkKnowledgeMounted', label: 'Learn and research' }),
  sparkKisan: Object.freeze({ owner: 'spark', screen: 'SP09', requiresSignIn: false, capability: 'sparkKisanMounted', label: 'Weather and Kisan tools' }),
  sparkUtilities: Object.freeze({ owner: 'spark', screen: 'SP10', requiresSignIn: false, capability: 'sparkUtilitiesMounted', label: 'Spark Utilities' }),
  sparkShopStudio: Object.freeze({ owner: 'spark', screen: 'SP11', requiresSignIn: true, capability: 'sparkShopStudioMounted', label: 'Open Vendor photo studio' }),
  music: Object.freeze({ owner: 'connect', screen: null, requiresSignIn: false, capability: 'licensedConnectMusic', label: 'Music in Connect' }),
  communityVideos: Object.freeze({ owner: 'connect', screen: null, requiresSignIn: false, capability: 'connectVibes', label: 'Videos in Connect' }),
  externalTrendingVideos: Object.freeze({ owner: null, screen: null, requiresSignIn: false, capability: 'approvedOfficialVideoProvider', label: 'Regional trending videos' }),
  sparkAssistant: Object.freeze({ owner: 'spark', screen: 'SP02', requiresSignIn: true, capability: 'sparkGatewayAvailable', label: 'Ask Spark' }),
});
export const SPARK_CONTENT_FEATURES = FEATURES;
export function sparkContentHandoff(feature, capabilities = {}) {
  const spec = FEATURES[feature];
  if (!spec) return { state: 'unknown', message: 'This Spark tool is not recognized.' };
  if (!capabilities || capabilities[spec.capability] !== true) {
    return { state: 'unavailable', label: spec.label, message: spec.label + ' is not connected in this build.' };
  }
  if (spec.requiresSignIn && capabilities.signedIn !== true) {
    return { state: 'sign-in-required', label: spec.label, message: 'Sign in to continue.' };
  }
  if (!spec.owner) {
    return { state: 'unavailable', label: spec.label, message: 'An official video provider is required before enabling this feature.' };
  }
  return { state: 'ready', label: spec.label, destination: { area: spec.owner, screen: spec.screen } };
}
