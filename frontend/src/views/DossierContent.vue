<template><div ref="root" /></template>

<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { reportContent, type Audience } from '@/dossier/content'
import { publicFragment } from '@/dossier/public-format'

const props = defineProps<{ body: string; audience: Audience }>()
const root = ref<HTMLDivElement>()
// 公开口径与独立 HTML 同源；内部复核口径保持原行为。
watchEffect(() =>
  root.value?.replaceChildren(
    props.audience === 'public' ? publicFragment(props.body) : reportContent(props.body, 'review'),
  ),
)
</script>
