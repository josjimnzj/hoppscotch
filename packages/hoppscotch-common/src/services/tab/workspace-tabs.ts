import { Container } from "dioc"
import { computed, nextTick, reactive, ref, readonly, type Ref } from "vue"
import { cloneDeep, isEqual, omit } from "lodash-es"
import type { HoppGQLRequest, HoppRESTRequest } from "@hoppscotch/data"
import { getDefaultRESTRequest } from "~/helpers/rest/default"
import { HoppTabSaveContext, HoppTabDocument } from "~/helpers/tab/document"
import { getService } from "~/modules/dioc"
import { PersistenceService, STORE_KEYS } from "../persistence"
import type { Workspace } from "../workspace.service"
import { TabService } from "./tab"
import { HoppTab, PersistableTabState, ProtocolDrafts } from "."

export type { ProtocolDrafts }

/**
 * Tab service for the unified workspace tab system.
 *
 * Hosts both REST request tabs (`type: "request"`) and GraphQL request tabs
 * (`type: "gql-request"`) alongside other unified document types
 * (`example-response`, `test-runner`, ...). The standalone `/graphql` page
 * keeps its own `GQLTabService`; do not route unified flows through that.
 *
 * Tabs are scoped per workspace, like Postman: only the tabs of the attached
 * workspace (kept in sync with `WorkspaceService.currentWorkspace`) are shown.
 * Switching workspace parks the current tabs under their workspace key and
 * brings back the parked tabs of the new one, or a fresh empty tab.
 */
export class WorkspaceTabsService extends TabService<HoppTabDocument> {
  public static readonly ID = "WORKSPACE_TABS_SERVICE"

  // Workspace this tab service is attached to. Mirrors `WorkspaceService.currentWorkspace`.
  // Forward-looking: future tab features may scope tabs by workspace.
  private readonly _attachedWorkspace: Ref<Workspace> = ref<Workspace>({
    type: "personal",
  })
  public readonly attachedWorkspace = readonly(this._attachedWorkspace)

  // Tabs of the workspaces that aren't shown, by workspace key. Holds the
  // live tab objects (not copies), so a request still running in a parked
  // tab writes its result into it.
  private readonly parkedWorkspaces = reactive(
    new Map<string, ParkedWorkspaceTabs>()
  ) as Map<string, ParkedWorkspaceTabs>

  // TODO: Moving this to `onServiceInit` breaks `persistableTabState`
  // Figure out how to fix this
  constructor(c: Container) {
    super(c)

    this.tabMap.set("test", {
      id: "test",
      document: {
        type: "request",
        request: getDefaultRESTRequest(),
        isDirty: false,
        optionTabPreference: "params",
      },
    })

    this.watchCurrentTabID()
  }

  /**
   * Attach the given workspace to this tab service. Called by the workspace
   * service whenever the current workspace changes.
   *
   * When the workspace actually changes, the shown tabs are parked under the
   * old workspace's key and the new workspace's parked tabs are shown (or a
   * single empty tab when it has none). With `discardUnsaved`, unsaved tabs
   * of the old workspace are dropped instead of parked.
   */
  public attachToWorkspace(
    workspace: Workspace,
    options: { discardUnsaved?: boolean } = {}
  ) {
    const previousKey = getWorkspaceTabsKey(this._attachedWorkspace.value)
    const nextKey = getWorkspaceTabsKey(workspace)

    this._attachedWorkspace.value = workspace

    if (previousKey !== nextKey) {
      this.parkShownTabs(previousKey, options.discardUnsaved ?? false)
      this.showParkedTabs(nextKey)
    }

    for (const id of this.tabMap.keys()) {
      const stored = this.tabMap.get(id)
      if (stored && !stored.workspaceHandle) {
        stored.workspaceHandle = workspace
      }
    }
  }

  /** Workspace keys that have parked tabs. */
  public getParkedWorkspaceKeys(): string[] {
    return Array.from(this.parkedWorkspaces.keys())
  }

  /**
   * Forget the parked tabs of every workspace matching `predicate` (e.g. all
   * team workspaces on logout). The shown workspace is never affected.
   */
  public discardParkedWorkspaces(predicate: (key: string) => boolean) {
    for (const key of Array.from(this.parkedWorkspaces.keys())) {
      if (predicate(key)) this.parkedWorkspaces.delete(key)
    }
  }

  private parkShownTabs(key: string, discardUnsaved: boolean) {
    const kept = this.tabOrdering.value
      .map((id) => this.tabMap.get(id)!)
      .filter((tab) => !(discardUnsaved && tab.document.isDirty))

    // A workspace left with nothing but an untouched empty tab has nothing
    // worth restoring — it gets a fresh one when it's shown again
    const onlyPristine =
      kept.length === 1 && this.isPristineDocument(kept[0].document)

    if (kept.length === 0 || onlyPristine) {
      this.parkedWorkspaces.delete(key)
      return
    }

    const keptIDs = new Set(kept.map((tab) => tab.id))

    this.parkedWorkspaces.set(key, {
      tabs: kept,
      currentTabID: keptIDs.has(this.currentTabID.value)
        ? this.currentTabID.value
        : kept[kept.length - 1].id,
      mruOrder: this.mruOrder.filter((id) => keptIDs.has(id)),
      recentlyClosedTabs: [...this.recentlyClosedTabs],
    })
  }

  private showParkedTabs(key: string) {
    const parked = this.parkedWorkspaces.get(key)
    this.parkedWorkspaces.delete(key)

    const previousIDs = [...this.tabOrdering.value]

    let tabs: HoppTab<HoppTabDocument>[]
    let currentTabID: string

    if (parked && parked.tabs.length > 0) {
      tabs = parked.tabs
      currentTabID = parked.currentTabID
    } else {
      const fresh: HoppTab<HoppTabDocument> = {
        id: this.generateNewTabID(),
        document: this.createDefaultDocument(),
        workspaceHandle: this._attachedWorkspace.value,
      }
      tabs = [fresh]
      currentTabID = fresh.id
    }

    for (const tab of tabs) this.tabMap.set(tab.id, tab)

    this.tabOrdering.value = tabs.map((tab) => tab.id)
    this.currentTabID.value = currentTabID
    this.mruOrder = parked?.mruOrder.length
      ? [...parked.mruOrder]
      : [currentTabID]
    this.mruNavigationIndex = -1
    this.recentlyClosedTabs = parked ? [...parked.recentlyClosedTabs] : []

    // Removed after the switch renders, like `closeTab`: components of the
    // old tabs may still read them while unmounting
    const shownIDs = new Set(this.tabOrdering.value)
    nextTick(() => {
      for (const id of previousIDs) {
        if (!shownIDs.has(id) && !this.tabOrdering.value.includes(id)) {
          this.tabMap.delete(id)
        }
      }
    })
  }

  private findParkedTab(tabID: string) {
    for (const parked of this.parkedWorkspaces.values()) {
      const index = parked.tabs.findIndex((tab) => tab.id === tabID)
      if (index !== -1) return { parked, index }
    }
    return null
  }

  protected override findTab(tabID: string) {
    // A tab moved to the parked set stays in `tabMap` until the next tick;
    // the parked copy is the live one from the switch on
    if (this.tabOrdering.value.includes(tabID)) return this.tabMap.get(tabID)
    const found = this.findParkedTab(tabID)
    return found ? found.parked.tabs[found.index] : this.tabMap.get(tabID)
  }

  protected override storeTab(tabID: string, tab: HoppTab<HoppTabDocument>) {
    if (!this.tabOrdering.value.includes(tabID)) {
      const found = this.findParkedTab(tabID)
      if (found) {
        found.parked.tabs[found.index] = tab
        return
      }
    }
    this.tabMap.set(tabID, tab)
  }

  /** Shown tabs followed by the parked tabs of every other workspace. */
  private allTabs(): HoppTab<HoppTabDocument>[] {
    const shown = this.tabOrdering.value.map((id) => this.tabMap.get(id)!)
    const parked = Array.from(this.parkedWorkspaces.values()).flatMap(
      (p) => p.tabs
    )
    return [...shown, ...parked]
  }

  /**
   * Override to tag newly-created tabs with the currently attached workspace.
   *
   * The assignment must go through the reactive proxy in `tabMap` (not the raw
   * `tab` reference returned by `super.createNewTab`) so Vue consumers reading
   * via `tabMap.get(id).workspaceHandle` actually see the change.
   */
  public override createNewTab(
    document: HoppTabDocument,
    switchToIt = true
  ): HoppTab<HoppTabDocument> {
    const tab = super.createNewTab(document, switchToIt)
    const stored = this.tabMap.get(tab.id)
    if (stored) stored.workspaceHandle = this._attachedWorkspace.value
    return tab
  }

  /**
   * Override to tag restored tabs with the currently attached workspace.
   * `workspaceHandle` is intentionally not persisted — fidelity across boots
   * is best-effort and tabs adopt whatever workspace is active at restore time.
   *
   * Iterates via `tabMap` so writes go through the reactive proxy.
   */
  public override loadTabsFromPersistedState(
    data: PersistableWorkspaceTabsState
  ): void {
    super.loadTabsFromPersistedState(data)

    const workspace = this._attachedWorkspace.value
    for (const id of this.tabMap.keys()) {
      const stored = this.tabMap.get(id)
      if (stored) stored.workspaceHandle = workspace
    }

    // Rehydrate opposite-protocol shadow drafts (the base loader only
    // restores {tabID, doc})
    for (const entry of data?.orderedDocs ?? []) {
      if (entry.protocolDrafts) {
        const stored = this.tabMap.get(entry.tabID)
        if (stored) stored.protocolDrafts = entry.protocolDrafts
      }
    }

    if (!data) return

    this.parkedWorkspaces.clear()
    for (const [key, state] of Object.entries(data.stashedWorkspaces ?? {})) {
      if (state.orderedDocs.length === 0) continue
      this.parkedWorkspaces.set(key, parkedFromPersisted(state))
    }

    // State saved before workspace scoping has no key: it was the personal
    // workspace's. Tabs saved while another workspace was shown are parked
    // under it, and the attached workspace's own tabs are shown.
    const savedKey = data.workspaceKey ?? PERSONAL_WORKSPACE_KEY
    const attachedKey = getWorkspaceTabsKey(this._attachedWorkspace.value)
    if (savedKey !== attachedKey) {
      this.parkShownTabs(savedKey, false)
      this.showParkedTabs(attachedKey)
    }
  }

  protected override createDefaultDocument(): HoppTabDocument {
    return {
      type: "request",
      request: getDefaultRESTRequest(),
      isDirty: false,
    }
  }

  protected override isPristineDocument(doc: HoppTabDocument): boolean {
    if (doc.type !== "request" || doc.isDirty || doc.saveContext) return false
    // ids are generated per request, so they never match the default
    const identity = ["id", "_ref_id"]
    return isEqual(
      omit(doc.request, identity),
      omit(getDefaultRESTRequest(), identity)
    )
  }

  /**
   * Read the protocol drafts for a given tab. Returns `undefined` if no drafts
   * have been stored for the tab yet. Drafts live on the tab object, so they
   * automatically survive `closeTab` → `reopenClosedTab` and are garbage-
   * collected when the tab is permanently destroyed.
   */
  public getProtocolDraft(tabID: string): ProtocolDrafts | undefined {
    return this.tabMap.get(tabID)?.protocolDrafts
  }

  /**
   * Snapshot a request, plus the tab's dirty flag, as the draft for one
   * protocol. Stored as a deep clone so subsequent mutations to the original
   * request don't leak into the draft.
   */
  public setProtocolDraft(
    tabID: string,
    kind: "rest",
    request: HoppRESTRequest,
    isDirty: boolean
  ): void
  public setProtocolDraft(
    tabID: string,
    kind: "gql",
    request: HoppGQLRequest,
    isDirty: boolean
  ): void
  public setProtocolDraft(
    tabID: string,
    kind: "rest" | "gql",
    request: HoppRESTRequest | HoppGQLRequest,
    isDirty: boolean
  ): void {
    const tab = this.tabMap.get(tabID)
    if (!tab) return
    const drafts = tab.protocolDrafts ?? {}
    if (kind === "rest") {
      drafts.rest = { request: cloneDeep(request as HoppRESTRequest), isDirty }
    } else {
      drafts.gql = { request: cloneDeep(request as HoppGQLRequest), isDirty }
    }
    tab.protocolDrafts = drafts
  }

  /**
   * Drop both protocol drafts for a tab. NOT called automatically on save —
   * round-trip preservation is the point of drafts, so successful saves leave
   * the opposite-protocol draft intact. Intended for an explicit user action
   * (e.g. a future "reset to defaults" affordance) or programmatic cleanup.
   */
  public clearProtocolDrafts(tabID: string): void {
    const tab = this.tabMap.get(tabID)
    if (tab) tab.protocolDrafts = undefined
  }

  // override persistableTabState to remove response from the document
  public override persistableTabState = computed<PersistableWorkspaceTabsState>(
    () => ({
      lastActiveTabID: this.currentTabID.value,
      orderedDocs: this.tabOrdering.value.map((tabID) =>
        // tab ordering is guaranteed to have value for this key
        toPersistedTab(this.tabMap.get(tabID)!)
      ),
      workspaceKey: getWorkspaceTabsKey(this._attachedWorkspace.value),
      stashedWorkspaces: Object.fromEntries(
        Array.from(this.parkedWorkspaces.entries()).map(([key, parked]) => [
          key,
          {
            lastActiveTabID: parked.currentTabID,
            orderedDocs: parked.tabs.map(toPersistedTab),
          },
        ])
      ),
    })
  )

  protected async loadPersistedState(): Promise<PersistableTabState<HoppTabDocument> | null> {
    const persistenceService = getService(PersistenceService)
    const savedState = await persistenceService.getNullable<
      PersistableTabState<HoppTabDocument>
    >(STORE_KEYS.REST_TABS)
    return savedState
  }

  private matchesSaveContext(
    tab: HoppTab<HoppTabDocument>,
    ctx: HoppTabSaveContext
  ) {
    if (tab.document.type === "test-runner") return false

    // For `team-collection` request id can be considered unique
    if (ctx?.originLocation === "team-collection") {
      return (
        tab.document.saveContext?.originLocation === "team-collection" &&
        tab.document.saveContext.requestID === ctx.requestID &&
        tab.document.saveContext.exampleID === ctx.exampleID
      )
    }

    const tabCtx = tab.document.saveContext

    if (tabCtx?.originLocation !== "user-collection") return false
    if (tabCtx.exampleID !== ctx?.exampleID) return false

    // A tab whose context predates ref ids is still identified by the request
    // it holds. Truthiness, not a null check: some creation paths store `""`,
    // which is not an identity.
    const tabRefID =
      tabCtx.requestRefID ||
      (tab.document.type === "request"
        ? tab.document.request._ref_id || tab.document.request.id
        : undefined)

    // A lookup that names its request is authoritative — a tab with a
    // different or missing identity is not that request, even at matching
    // coordinates, which may have been reused since the tab was bound.
    if (ctx?.requestRefID) {
      return tabRefID === ctx.requestRefID
    }

    // Position is all that's left when the lookup carries no identity
    return (
      tabCtx.folderPath === ctx?.folderPath &&
      tabCtx.requestIndex === ctx?.requestIndex
    )
  }

  /**
   * Returns every tab matching the save context — a request can be open in
   * more than one tab, and a write-back that skips one leaves it holding
   * stale content that its next save persists.
   */
  public getTabsRefWithSaveContext(ctx: HoppTabSaveContext) {
    return this.allTabs()
      .filter((tab) => this.matchesSaveContext(tab, ctx))
      .map((tab) => this.getTabRef(tab.id))
  }

  public getTabRefWithSaveContext(ctx: HoppTabSaveContext) {
    for (const tab of this.allTabs()) {
      if (this.matchesSaveContext(tab, ctx)) return this.getTabRef(tab.id)
    }

    return null
  }

  /** Unsaved tabs of the shown workspace. */
  public getDirtyTabsCount() {
    let count = 0

    for (const tab of this.tabOrdering.value.map((id) =>
      this.tabMap.get(id)!
    )) {
      if (tab.document.isDirty) count++
    }

    return count
  }
}

export const PERSONAL_WORKSPACE_KEY = "personal"

/** Key under which a workspace's tabs are kept: `personal` or `team:<id>`. */
export const getWorkspaceTabsKey = (workspace: Workspace): string =>
  workspace.type === "team" && workspace.teamID
    ? `team:${workspace.teamID}`
    : PERSONAL_WORKSPACE_KEY

export const isTeamWorkspaceTabsKey = (key: string) => key.startsWith("team:")

type ParkedWorkspaceTabs = {
  tabs: HoppTab<HoppTabDocument>[]
  currentTabID: string
  mruOrder: string[]
  recentlyClosedTabs: Array<{ tab: HoppTab<HoppTabDocument>; index: number }>
}

export type PersistableWorkspaceTabsState =
  PersistableTabState<HoppTabDocument> & {
    /** Workspace the top-level tabs belong to; absent in older saves. */
    workspaceKey?: string
    /** Tabs of the other workspaces, by workspace key. */
    stashedWorkspaces?: Record<string, PersistableTabState<HoppTabDocument>>
  }

const parkedFromPersisted = (
  state: PersistableTabState<HoppTabDocument>
): ParkedWorkspaceTabs => {
  const tabs = state.orderedDocs.map(({ tabID, doc, protocolDrafts }) => ({
    id: tabID,
    document: doc,
    ...(protocolDrafts ? { protocolDrafts } : {}),
  }))
  const ids = tabs.map((tab) => tab.id)

  return {
    tabs,
    currentTabID: ids.includes(state.lastActiveTabID)
      ? state.lastActiveTabID
      : ids[ids.length - 1],
    mruOrder: ids,
    recentlyClosedTabs: [],
  }
}

// Strips run-time state (responses, test runs) that must not be persisted
const toPersistedTab = (tab: HoppTab<HoppTabDocument>) => {
  // Persist the opposite-protocol shadow draft (if any) so the unsaved
  // pre-switch request survives a page refresh like the document does
  const protocolDrafts = tab.protocolDrafts

  if (
    tab.document.type === "example-response" ||
    tab.document.type === "gql-example-response"
  ) {
    return {
      tabID: tab.id,
      doc: tab.document,
      protocolDrafts,
    }
  }

  if (tab.document.type === "test-runner") {
    // Run results are deliberately not persisted: the collection schema
    // strips `response`/`testResults`/counters so restored rows come back
    // empty anyway, and per-iteration trees can blow the localStorage
    // quota. The whole run is dropped; the tab restores ready to run.
    return {
      tabID: tab.id,
      doc: {
        ...tab.document,
        // The debounced persist fires during a run, so a tab killed
        // mid-run would restore as "running". Normalize to "stopped",
        // never "idle" — an idle runner tab auto-runs on mount.
        status:
          tab.document.status === "running"
            ? ("stopped" as const)
            : tab.document.status,
        request: null,
        response: null,
        // Drop the run outright rather than half of it: an iteration
        // list without its result trees restores a summary over an
        // empty table.
        resultCollection: undefined,
        iterationResults: undefined,
        selectedIteration: 0,
        // Meaningless without the result rows it points into.
        selectedRequestPath: undefined,
        testRunnerMeta: {
          totalRequests: 0,
          completedRequests: 0,
          totalTests: 0,
          passedTests: 0,
          failedTests: 0,
          totalTime: 0,
        },
      },
      protocolDrafts,
    }
  }

  if (tab.document.type === "gql-request") {
    return {
      tabID: tab.id,
      doc: {
        ...tab.document,
        response: null,
        // see the sentinel note on the request-doc branch below
        testResults:
          tab.document.testResults === null
            ? undefined
            : tab.document.testResults,
      },
      protocolDrafts,
    }
  }

  // REST + GQL request docs
  return {
    tabID: tab.id,
    doc: {
      ...tab.document,
      response: null,
      // `null` is the run-in-flight sentinel — persisting it verbatim
      // would restore into a permanent loading state with no run to
      // ever clear it
      testResults:
        tab.document.testResults === null
          ? undefined
          : tab.document.testResults,
    },
    protocolDrafts,
  }
}
