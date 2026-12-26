<!--
  AccountEmpty.vue —— 个人中心各 tab 的通用空态（图标 + 标题 + 说明 + 可选操作）
-->
<script setup>
defineProps({
  icon: { type: [Object, Function], required: true },
  title: { type: String, required: true },
  desc: { type: String, default: '' }
})
</script>

<template>
  <div class="acct-empty">
    <span class="acct-empty__icon" aria-hidden="true">
      <el-icon :size="26"><component :is="icon" /></el-icon>
    </span>
    <p class="acct-empty__title">{{ title }}</p>
    <p v-if="desc" class="acct-empty__desc">{{ desc }}</p>
    <div v-if="$slots.default" class="acct-empty__actions">
      <slot />
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '../account.scss';
</style>
