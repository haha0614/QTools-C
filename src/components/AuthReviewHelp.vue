<!--
  AuthReviewHelp.vue —— 待审核 / 审核相关提示旁的「联系站长」浮层（2027-01-01）
  交互：鼠标悬停、键盘聚焦或点击（移动端）问号图标时显示；鼠标移出 / 失焦自动收起。
  占位：二维码和邮箱暂时是占位值；后续只改下面的 ADMIN_QR_URL / ADMIN_EMAIL 两处即可。
-->
<script setup>
/** 站长二维码图片地址；留空显示「二维码 / 占位」占位块 */
const ADMIN_QR_URL = ''
/** 站长邮箱；留空显示「待配置（占位）」 */
const ADMIN_EMAIL = ''
</script>

<template>
  <span class="qt-review-help" data-testid="review-help">
    <button
      type="button"
      class="qt-review-help__trigger"
      aria-label="查看站长联系方式"
      aria-haspopup="true"
      data-testid="review-help-trigger"
    >
      <span aria-hidden="true">!</span>
    </button>
    <span class="qt-review-help__pop" role="tooltip" data-testid="review-help-popover">
      <span class="qt-review-help__card">
        <span class="qt-review-help__qr" data-testid="review-qr-placeholder">
          <img v-if="ADMIN_QR_URL" :src="ADMIN_QR_URL" alt="站长二维码" />
          <template v-else>
            <span class="qt-review-help__qr-mark">二维码</span>
            <span>占位</span>
          </template>
        </span>
        <span class="qt-review-help__meta">
          <span class="qt-review-help__title">联系站长审核</span>
          <span class="qt-review-help__email" data-testid="review-email-placeholder">
            站长邮箱：{{ ADMIN_EMAIL || '待配置（占位）' }}
          </span>
        </span>
      </span>
    </span>
  </span>
</template>

<style scoped lang="scss">
.qt-review-help {
  position: relative;
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  vertical-align: middle;
}

.qt-review-help__trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 1px solid currentColor;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  cursor: help;
  transition: background-color 0.14s;

  &:hover,
  &:focus-visible {
    background-color: var(--qt-bg-hover);
  }

  &:focus-visible {
    outline: 2px solid var(--qt-primary);
    outline-offset: 2px;
  }
}

/* 外层 padding-top 作为 hover 桥接区：鼠标从感叹号移到浮层卡片时不会中途消失 */
.qt-review-help__pop {
  position: absolute;
  top: 100%;
  left: -8px;
  z-index: 20;
  padding-top: 8px;
  opacity: 0;
  visibility: hidden;
  transform: translateY(-4px);
  transition: opacity 0.14s ease, transform 0.14s ease, visibility 0.14s ease;
  pointer-events: none;
}

.qt-review-help:hover .qt-review-help__pop,
.qt-review-help:focus-within .qt-review-help__pop {
  opacity: 1;
  visibility: visible;
  transform: translateY(0);
  pointer-events: auto;
}

.qt-review-help__card {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 290px;
  padding: 10px;
  box-sizing: border-box;
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-sm);
  background: var(--qt-bg-elevated);
  box-shadow: var(--qt-shadow-pop);
  color: var(--qt-text-primary);
  text-align: left;
  white-space: normal;
}

.qt-review-help__qr {
  display: flex;
  flex: 0 0 88px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 88px;
  height: 88px;
  gap: 2px;
  box-sizing: border-box;
  border: 1px dashed var(--qt-border-strong);
  border-radius: var(--qt-radius-xs);
  background: var(--qt-bg-subtle);
  color: var(--qt-text-tertiary);
  font-size: 12px;
  line-height: 1.3;
}

.qt-review-help__qr img {
  width: 100%;
  height: 100%;
  border-radius: 3px;
  object-fit: contain;
}

.qt-review-help__qr-mark {
  color: var(--qt-text-secondary);
  font-weight: 600;
}

.qt-review-help__meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 4px;
}

.qt-review-help__title {
  color: var(--qt-text-primary);
  font-size: 13px;
  font-weight: 600;
}

.qt-review-help__email {
  color: var(--qt-text-secondary);
  font-size: 12px;
  line-height: 1.5;
  word-break: break-all;
}
</style>
