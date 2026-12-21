<template>
  <div v-show="!empty" class="home-ad">
    <ins v-if="ready" ref="ad" class="adsbygoogle"
      :style="sidebar ? 'display:block' : 'display:block;width:100%;max-width:970px;height:250px;margin:auto'"
      :data-ad-client="publisherId" :data-ad-slot="slotId"
      :data-ad-format="sidebar ? 'auto' : null"></ins>
  </div>
</template>

<script>
export default {
  props: {
    publisherId: { type: String, required: true },
    slotId: { type: String, required: true },
    sidebar: Boolean,
  },
  data() {
    return { ready: false, empty: false };
  },
  mounted() {
    if (!window.IntersectionObserver) {
      this.requestAd();
      return;
    }
    this.nearby = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) this.requestAd();
    }, { rootMargin: '300px 0px' });
    this.nearby.observe(this.$el);
  },
  beforeDestroy() {
    if (this.nearby) this.nearby.disconnect();
    if (this.status) this.status.disconnect();
  },
  methods: {
    requestAd() {
      if (this.ready || !this.$el.offsetWidth || !this.publisherId || !this.slotId) return;
      this.ready = true;
      if (this.nearby) this.nearby.disconnect();
      this.$nextTick(() => {
        const ad = this.$refs.ad;
        if (!ad || !ad.isConnected || ad.hasAttribute('data-adsbygoogle-status')) return;
        this.status = new MutationObserver(() => {
          const state = ad.getAttribute('data-ad-status');
          if (state === 'unfilled') this.empty = true;
          if (state === 'filled' || state === 'unfilled') this.status.disconnect();
        });
        this.status.observe(ad, { attributes: true, attributeFilter: ['data-ad-status'] });
        try {
          // The shared layout loads AdSense once. Queue one request per mounted unit.
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch (error) {
          this.status.disconnect();
          this.empty = true;
        }
      });
    },
  },
};
</script>

<style scoped>
.home-ad {
  min-height: 250px;
}
</style>
