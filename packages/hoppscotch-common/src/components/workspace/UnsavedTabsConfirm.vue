<template>
  <HoppSmartModal
    v-if="pending"
    dialog
    role="dialog"
    aria-modal="true"
    :title="t('workspace.unsaved_tabs_title')"
    @close="resolve(null)"
  >
    <template #body>
      <div class="flex flex-col space-y-4">
        <p>
          {{
            t("workspace.unsaved_tabs_body", {
              count: pending.unsavedCount,
              workspace: workspaceName(pending.from),
            })
          }}
        </p>
        <HoppSmartCheckbox
          :on="keepUnsavedTabs"
          @change="keepUnsavedTabs = !keepUnsavedTabs"
        >
          {{ t("workspace.keep_unsaved_tabs") }}
        </HoppSmartCheckbox>
      </div>
    </template>
    <template #footer>
      <span class="flex space-x-2">
        <HoppButtonPrimary
          v-focus
          :label="t('workspace.switch')"
          outline
          @click="resolve({ keepUnsavedTabs })"
        />
        <HoppButtonSecondary
          :label="t('action.cancel')"
          filled
          outline
          @click="resolve(null)"
        />
      </span>
    </template>
  </HoppSmartModal>
</template>

<script setup lang="ts">
import { useService } from "dioc/vue"
import { onBeforeUnmount, ref } from "vue"
import { useI18n } from "~/composables/i18n"
import { Workspace, WorkspaceService } from "~/services/workspace.service"

type Answer = { keepUnsavedTabs: boolean } | null

const t = useI18n()
const workspaceService = useService(WorkspaceService)

const pending = ref<{
  unsavedCount: number
  from: Workspace
  done: (answer: Answer) => void
} | null>(null)

// Keeping the tabs is the default, like Postman
const keepUnsavedTabs = ref(true)

const workspaceName = (workspace: Workspace) =>
  workspace.type === "team" && workspace.teamName
    ? workspace.teamName
    : t("workspace.personal")

const resolve = (answer: Answer) => {
  pending.value?.done(answer)
  pending.value = null
}

const unregister = workspaceService.setUnsavedTabsSwitchConfirmer(
  ({ unsavedCount, from }) =>
    new Promise<Answer>((done) => {
      // A newer request supersedes one still open
      pending.value?.done(null)
      keepUnsavedTabs.value = true
      pending.value = { unsavedCount, from, done }
    })
)

onBeforeUnmount(() => {
  resolve(null)
  unregister()
})
</script>
