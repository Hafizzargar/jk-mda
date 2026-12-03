import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_FACEBOOK_CHANNELS,
  facebookChannelsToWireFeeds,
  getConfiguredFacebookChannels,
} from '../lib/newsroom/facebook-channels';
import { getAllConfiguredIntakeFeeds } from '../lib/newsroom/wire-feeds';
import { evaluateNewsImportance, isPromotionalOrSponsoredPost } from '../lib/newsroom/editorial-importance';
import { OFFICIAL_NEWS_FEEDS } from '../lib/newsroom/news-intel';

describe('Regional Facebook Channels & Anti-Promotion Guard', () => {
  it('blocks coaching institute, shop, showroom, and business self-promotions while keeping real news', () => {
    const promo1 = isPromotionalOrSponsoredPost(
      'Admissions Open at Apex Coaching Institute Doda — New NEET Batch Starting Soon',
      'Limited seats available. Enroll now and call +919876543210.'
    );
    assert.equal(promo1.promotional, true);

    const promo2 = isPromotionalOrSponsoredPost(
      'Grand Opening of Royal Fashion Showroom in Kishtwar with Flat 30% Off',
      'Visit our shop today for festive mega discount offers.'
    );
    assert.equal(promo2.promotional, true);

    const evalPromo = evaluateNewsImportance(
      'Join our Spoken English Academy Bhaderwah — Free Demo Classes',
      'Register today for scholarship cum admission test.'
    );
    assert.equal(evalPromo.blockedAsFluff, true);

    const realIncidentAtShop = evaluateNewsImportance(
      'Fire breaks out at electronics showroom in Udhampur main market, 2 injured',
      'Fire tenders rushed to douse the blaze.'
    );
    assert.equal(realIncidentAtShop.blockedAsFluff, false);
    assert.equal(realIncidentAtShop.important, true);

    const kargilNews = evaluateNewsImportance(
      'Zojila Pass closed due to heavy snowfall; Kargil patients stranded near Drass',
      'Administration deployed snow clearance machines and ambulance support.'
    );
    assert.equal(kargilNews.blockedAsFluff, false);
    assert.ok(kargilNews.score > 0);
  });

  it('provides verified default regional Facebook channels covering Doda, Kishtwar, Bhaderwah, Leh, Kargil, Reasi, Udhampur & remote areas', () => {
    const namesAndRegions = DEFAULT_FACEBOOK_CHANNELS.map(
      (c) => `${c.name} ${c.region} ${c.district || ''} ${c.notes || ''}`.toLowerCase()
    ).join(' ');

    for (const requiredArea of ['doda', 'kishtwar', 'bhaderwah', 'leh', 'kargil', 'reasi', 'udhampur', 'remote']) {
      assert.ok(namesAndRegions.includes(requiredArea), `Missing coverage for ${requiredArea}`);
    }

    assert.ok(DEFAULT_FACEBOOK_CHANNELS.every((c) => c.blockPromotions === true));
    assert.ok(DEFAULT_FACEBOOK_CHANNELS.every((c) => c.facebookUrl.startsWith('https://www.facebook.com/')));
  });

  it('merges enabled Facebook channels into configured intake feeds cleanly and respects disabled status', () => {
    const channels = getConfiguredFacebookChannels({
      disabled_facebook_channels: ['fb-voice-of-ladakh-kargil'],
    });
    const kargilCh = channels.find((c) => c.id === 'fb-voice-of-ladakh-kargil');
    assert.equal(kargilCh?.status, 'disabled');

    const activeWireFromFb = facebookChannelsToWireFeeds(channels);
    assert.equal(activeWireFromFb.some((f) => f.id === 'fb-voice-of-ladakh-kargil'), false);
    assert.equal(activeWireFromFb.some((f) => f.id === 'fb-chenab-times'), true);

    const allMerged = getAllConfiguredIntakeFeeds(
      { disabled_facebook_channels: ['fb-voice-of-ladakh-kargil'] },
      OFFICIAL_NEWS_FEEDS
    );
    assert.ok(allMerged.some((f) => f.id === 'fb-chenab-times'));
    assert.ok(allMerged.some((f) => f.id === 'fb-fast-kargil-zanskar'));
    assert.equal(allMerged.some((f) => f.id === 'fb-voice-of-ladakh-kargil'), false);
    assert.ok(allMerged.some((f) => f.name === 'Greater Kashmir'));
  });
});
