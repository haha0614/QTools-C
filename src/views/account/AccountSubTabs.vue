<!--
  AccountSubTabs.vue —— 个人中心 tab 内的二级切换（收藏：视频/工具；历史：观看记录/工具使用）
  受控组件：props.tabs [{ key, label }] + v-model（当前 key）。
-->
<script setup>
defineProps({
  tabs: { type: Array, required: true },
  modelValue: { type: String, required: true }
})
defineEmits(['update:modelValue'])
</script>

<template>
  <div class="acct-subtabs" role="tablist" aria-label="子分类">
    <button
      v-for="tab in tabs"
      :key="tab.key"
      type="button"
      role="tab"
      class="acct-subtab"
      :class="{ 'is-active': modelValue === tab.key }"
      :aria-selected="modelValue === tab.key"
      :data-testid="'subtab-' + tab.key"
      @click="$emit('update:modelValue', tab.key)"
    >
      {{ tab.label }}
    </button>
  </div>
</template>

<style scoped lang="scss">
@use '../account.scss';

.acct-subtabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 16px;
}
.acct-subtab {
  padding: 5px 14px;
  border: 1px solid transparent;
  border-radius: var(--qt-radius-pill);
  background: transparent;
  color: var(--qt-text-secondary);
  font-size: 14px;
  line-height: 1.6;
  cursor: pointer;
  transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease;
}
.acct-subtab:hover {
  color: var(--qt-text-primary);
  background: var(--qt-bg-hover);
}
.acct-subtab:focus-visible {
  outline: 2px solid var(--qt-primary);
  outline-offset: 2px;
}
.acct-subtab.is-active {
  color: var(--qt-text-primary);
  background: var(--qt-bg-card);
  border-color: var(--qt-border);
  box-shadow: var(--qt-shadow-card);
  font-weight: 500;
}
</style>
