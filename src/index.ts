import { Dialog, Plugin, fetchSyncPost, openTab, showMessage } from "siyuan";
import { DEFAULT_TEMPLATE, buildDocPath } from "./template";
import "./index.css";

const STORAGE_NAME = "quickadd-config";

interface Notebook {
  id: string;
  name: string;
  closed?: boolean;
}

interface ApiResponse<T> {
  code: number;
  msg: string;
  data: T;
}

interface PathTemplatePreset {
  id: string;
  name: string;
  pattern: string;
  isDefault?: boolean;
}

interface PluginConfig {
  lastNotebookId: string;
  lastPathTemplateId: string;
  lastTags: string;
  pathTemplates: PathTemplatePreset[];
}

const DEFAULT_CONFIG: PluginConfig = {
  lastNotebookId: "",
  lastPathTemplateId: "monthly",
  lastTags: "",
  pathTemplates: [],
};

export default class SiyuanQuickAdd extends Plugin {
  private config: PluginConfig = { ...DEFAULT_CONFIG };

  async onload() {
    await this.loadConfig();

    this.addCommand({
      langKey: "quickCreateDoc",
      callback: () => {
        this.openCreateDialog();
      },
    });

    this.addTopBar({
      icon: "iconFile",
      title: this.t("topBarTitle"),
      position: "right",
      callback: () => {
        this.openCreateDialog();
      },
    });
  }

  private async loadConfig() {
    try {
      const data = await this.loadData(STORAGE_NAME);
      this.config = this.normalizeConfig(data);
    } catch {
      this.config = this.normalizeConfig(undefined);
    }
  }

  private async saveConfig(nextConfig: PluginConfig) {
    this.config = nextConfig;
    await this.saveData(STORAGE_NAME, nextConfig);
  }

  private openCreateDialog() {
    const dialog = new Dialog({
      title: this.t("dialogTitle"),
      width: "520px",
      content: `
        <div class="siyuan-quickadd-form">
          <label class="siyuan-quickadd-field">
            <span class="siyuan-quickadd-label">${this.t("notebook")}</span>
            <select class="b3-select fn__block" data-qa="notebook">
              <option value="">${this.t("loadingNotebooks")}</option>
            </select>
          </label>
          <label class="siyuan-quickadd-field">
            <span class="siyuan-quickadd-label">${this.t("pathTemplate")}</span>
            <div class="siyuan-quickadd-inline">
              <select class="b3-select fn__block" data-qa="path-template"></select>
              <button class="b3-button b3-button--outline" data-qa="manage-path-templates">${this.t("manage")}</button>
            </div>
            <span class="siyuan-quickadd-hint" data-qa="path-template-preview"></span>
          </label>
          <label class="siyuan-quickadd-field">
            <span class="siyuan-quickadd-label">${this.t("title")}</span>
            <input class="b3-text-field fn__block" data-qa="title" />
            <span class="siyuan-quickadd-hint" data-qa="doc-path-preview"></span>
          </label>
          <label class="siyuan-quickadd-checkbox">
            <input type="checkbox" data-qa="add-tags" />
            <span>${this.t("addTags")}</span>
          </label>
          <label class="siyuan-quickadd-field" data-qa="tags-field">
            <span class="siyuan-quickadd-label">${this.t("tags")}</span>
            <input class="b3-text-field fn__block" data-qa="tags" placeholder="${this.t("tagsPlaceholder")}" />
            <span class="siyuan-quickadd-hint">${this.t("tagsHint")}</span>
          </label>
          <div class="siyuan-quickadd-actions">
            <button class="b3-button b3-button--cancel" data-qa="cancel">${this.t("cancel")}</button>
            <button class="b3-button b3-button--text" data-qa="create">${this.t("create")}</button>
          </div>
        </div>
      `,
    });

    const notebookSelect = mustQuery<HTMLSelectElement>(dialog.element, "[data-qa='notebook']");
    const pathTemplateSelect = mustQuery<HTMLSelectElement>(dialog.element, "[data-qa='path-template']");
    const pathTemplatePreview = mustQuery<HTMLElement>(dialog.element, "[data-qa='path-template-preview']");
    const managePathTemplatesButton = mustQuery<HTMLButtonElement>(dialog.element, "[data-qa='manage-path-templates']");
    const titleInput = mustQuery<HTMLInputElement>(dialog.element, "[data-qa='title']");
    const docPathPreview = mustQuery<HTMLElement>(dialog.element, "[data-qa='doc-path-preview']");
    const addTagsInput = mustQuery<HTMLInputElement>(dialog.element, "[data-qa='add-tags']");
    const tagsInput = mustQuery<HTMLInputElement>(dialog.element, "[data-qa='tags']");
    const cancelButton = mustQuery<HTMLButtonElement>(dialog.element, "[data-qa='cancel']");
    const createButton = mustQuery<HTMLButtonElement>(dialog.element, "[data-qa='create']");

    cancelButton.addEventListener("click", () => dialog.destroy());
    createButton.addEventListener("click", () => {
      this.createDocFromDialog(dialog, notebookSelect, pathTemplateSelect, titleInput, addTagsInput, tagsInput, createButton);
    });
    const updateDocPathPreview = () => this.updateDocPathPreview(pathTemplateSelect, titleInput, docPathPreview);
    const updateTagsState = () => {
      tagsInput.disabled = !addTagsInput.checked;
    };

    pathTemplateSelect.addEventListener("change", () => {
      this.updatePathTemplatePreview(pathTemplateSelect, pathTemplatePreview);
      updateDocPathPreview();
    });
    titleInput.addEventListener("input", updateDocPathPreview);
    managePathTemplatesButton.addEventListener("click", () => {
      this.openPathTemplateManager(() => {
        this.populatePathTemplateSelect(pathTemplateSelect);
        this.updatePathTemplatePreview(pathTemplateSelect, pathTemplatePreview);
        updateDocPathPreview();
      });
    });
    addTagsInput.addEventListener("change", updateTagsState);
    dialog.bindInput(titleInput, () => createButton.click());
    dialog.bindInput(tagsInput, () => createButton.click());

    this.populatePathTemplateSelect(pathTemplateSelect);
    this.updatePathTemplatePreview(pathTemplateSelect, pathTemplatePreview);
    addTagsInput.checked = false;
    tagsInput.value = this.config.lastTags;
    updateTagsState();
    updateDocPathPreview();
    titleInput.focus();
    this.populateNotebooks(notebookSelect);
  }

  private async populateNotebooks(select: HTMLSelectElement) {
    try {
      const notebooks = await this.getOpenNotebooks();
      select.innerHTML = "";

      if (notebooks.length === 0) {
        select.append(createOption("", this.t("noNotebook")));
        return;
      }

      select.append(createOption("", this.t("selectNotebook")));
      for (const notebook of notebooks) {
        select.append(createOption(notebook.id, notebook.name));
      }

      const configuredNotebookExists = notebooks.some((notebook) => notebook.id === this.config.lastNotebookId);
      if (configuredNotebookExists) {
        select.value = this.config.lastNotebookId;
      } else if (notebooks.length === 1) {
        select.value = notebooks[0].id;
      }
    } catch (error) {
      select.innerHTML = "";
      select.append(createOption("", this.t("loadNotebookFailed", { message: getErrorMessage(error) })));
      showMessage(this.t("loadNotebookFailed", { message: getErrorMessage(error) }), 6000, "error");
    }
  }

  private async createDocFromDialog(
    dialog: Dialog,
    notebookSelect: HTMLSelectElement,
    pathTemplateSelect: HTMLSelectElement,
    titleInput: HTMLInputElement,
    addTagsInput: HTMLInputElement,
    tagsInput: HTMLInputElement,
    createButton: HTMLButtonElement,
  ) {
    const notebookId = notebookSelect.value;
    const pathTemplateId = pathTemplateSelect.value;
    const pathTemplate = this.getPathTemplateById(pathTemplateId)?.pattern || "";
    const title = titleInput.value.trim();
    const addTags = addTagsInput.checked;
    const tags = addTags ? parseTags(tagsInput.value) : [];

    if (!notebookId) {
      showMessage(this.t("selectNotebook"), 4000, "error");
      notebookSelect.focus();
      return;
    }

    if (addTags && tags.length === 0) {
      showMessage(this.t("tagsRequired"), 4000, "error");
      tagsInput.focus();
      return;
    }

    let docPath: string;
    try {
      docPath = buildDocPath({ template: pathTemplate, title });
    } catch (error) {
      const messageKey = getErrorMessage(error);
      showMessage(this.t(messageKey), 4000, "error");
      if (messageKey === "titleRequired" || messageKey === "titleCannotContainPathSeparator") {
        titleInput.focus();
      } else {
        pathTemplateSelect.focus();
      }
      return;
    }

    createButton.disabled = true;
    try {
      await this.ensureParentDocs(notebookId, docPath);
      const docId = await this.createDocWithMarkdown(notebookId, docPath);
      await this.trySetDocTags(docId, tags);

      await this.saveConfig({
        ...this.config,
        lastNotebookId: notebookId,
        lastPathTemplateId: pathTemplateId,
        lastTags: addTags ? formatTagsInput(tags) : this.config.lastTags,
      });
      showMessage(this.t("created", { path: docPath }));
      dialog.destroy();

      if (docId) {
        await openTab({
          app: this.app,
          doc: {
            id: docId,
          },
        });
      }
    } catch (error) {
      showMessage(this.t("createFailed", { message: getErrorMessage(error) }), 6000, "error");
    } finally {
      createButton.disabled = false;
    }
  }

  private async trySetDocTags(docId: string, tags: string[]) {
    if (!docId || tags.length === 0) {
      return;
    }

    try {
      await this.setDocTags(docId, tags);
    } catch (error) {
      showMessage(this.t("setTagsFailed", { message: getErrorMessage(error) }), 6000, "error");
    }
  }

  private async setDocTags(docId: string, tags: string[]) {
    const response = await fetchSyncPost("/api/attr/setBlockAttrs", {
      id: docId,
      attrs: {
        tags: tags.join(","),
      },
    }) as ApiResponse<unknown>;

    if (response.code !== 0) {
      throw new Error(response.msg || "unknown error");
    }
  }

  private async ensureParentDocs(notebookId: string, docPath: string) {
    const pathSegments = splitDocPath(docPath);
    for (let depth = 1; depth < pathSegments.length; depth += 1) {
      const parentPath = `/${pathSegments.slice(0, depth).join("/")}`;
      const parentIds = await this.getIdsByHPath(notebookId, parentPath);
      if (parentIds.length === 0) {
        await this.createDocWithMarkdown(notebookId, parentPath);
      } else if (parentIds.length > 1) {
        throw new Error(this.t("ambiguousParentPath", { path: parentPath }));
      }
    }
  }

  private async getIdsByHPath(notebookId: string, path: string): Promise<string[]> {
    const response = await fetchSyncPost("/api/filetree/getIDsByHPath", {
      notebook: notebookId,
      path,
    }) as ApiResponse<string[]>;
    if (response.code !== 0) {
      throw new Error(response.msg || "unknown error");
    }
    return Array.isArray(response.data) ? response.data : [];
  }

  private async createDocWithMarkdown(notebookId: string, path: string, markdown = ""): Promise<string> {
    const response = await fetchSyncPost("/api/filetree/createDocWithMd", {
      notebook: notebookId,
      path,
      markdown,
    }) as ApiResponse<string>;

    if (response.code !== 0) {
      throw new Error(response.msg || "unknown error");
    }

    return response.data || "";
  }

  private async getOpenNotebooks(): Promise<Notebook[]> {
    const response = await fetchSyncPost("/api/notebook/lsNotebooks", {}) as ApiResponse<{ notebooks: Notebook[] }>;
    if (response.code !== 0) {
      throw new Error(response.msg || "unknown error");
    }
    return (response.data.notebooks || []).filter((notebook) => !notebook.closed);
  }

  private populatePathTemplateSelect(select: HTMLSelectElement) {
    select.innerHTML = "";
    for (const pathTemplate of this.config.pathTemplates) {
      select.append(createOption(pathTemplate.id, pathTemplate.pattern));
    }

    if (this.getPathTemplateById(this.config.lastPathTemplateId)) {
      select.value = this.config.lastPathTemplateId;
    } else {
      const defaultTemplate = this.getDefaultPathTemplate();
      select.value = defaultTemplate.id;
    }
  }

  private updatePathTemplatePreview(select: HTMLSelectElement, preview: HTMLElement) {
    const pathTemplate = this.getPathTemplateById(select.value);
    preview.textContent = pathTemplate ? this.t("selectedPreset", { name: pathTemplate.name }) : this.t("pathTemplateMissing");
  }

  private updateDocPathPreview(
    pathTemplateSelect: HTMLSelectElement,
    titleInput: HTMLInputElement,
    preview: HTMLElement,
  ) {
    const pathTemplate = this.getPathTemplateById(pathTemplateSelect.value)?.pattern || "";
    const title = titleInput.value.trim();

    if (!title) {
      preview.textContent = "";
      return;
    }

    try {
      const docPath = buildDocPath({ template: pathTemplate, title });
      preview.textContent = this.t("docPathPreview", {
        path: formatDocPathPreview(docPath),
      });
    } catch (error) {
      const messageKey = getErrorMessage(error);
      preview.textContent = this.t(messageKey);
    }
  }

  private openPathTemplateManager(onSave: () => void) {
    const dialog = new Dialog({
      title: this.t("managePathTemplates"),
      width: "760px",
      content: `
        <div class="siyuan-quickadd-form">
          <div class="siyuan-quickadd-template-list" data-qa="path-template-list"></div>
          <button class="b3-button b3-button--outline siyuan-quickadd-add" data-qa="add-path-template">${this.t("addPathTemplate")}</button>
          <div class="siyuan-quickadd-actions">
            <button class="b3-button b3-button--cancel" data-qa="cancel">${this.t("cancel")}</button>
            <button class="b3-button b3-button--text" data-qa="save">${this.t("save")}</button>
          </div>
        </div>
      `,
    });

    const list = mustQuery<HTMLElement>(dialog.element, "[data-qa='path-template-list']");
    const addButton = mustQuery<HTMLButtonElement>(dialog.element, "[data-qa='add-path-template']");
    const cancelButton = mustQuery<HTMLButtonElement>(dialog.element, "[data-qa='cancel']");
    const saveButton = mustQuery<HTMLButtonElement>(dialog.element, "[data-qa='save']");

    const renderRows = (pathTemplates: PathTemplatePreset[]) => {
      list.innerHTML = "";
      for (const pathTemplate of pathTemplates) {
        list.append(this.createPathTemplateRow(pathTemplate));
      }
    };

    renderRows(this.config.pathTemplates);

    addButton.addEventListener("click", () => {
      list.append(this.createPathTemplateRow({
        id: createId(),
        name: this.t("newPathTemplate"),
        pattern: DEFAULT_TEMPLATE,
      }));
    });
    cancelButton.addEventListener("click", () => dialog.destroy());
    saveButton.addEventListener("click", async () => {
      const nextPathTemplates = this.readPathTemplateRows(list);
      if (!nextPathTemplates) {
        return;
      }

      const selectedTemplate = nextPathTemplates.find((pathTemplate) => pathTemplate.id === this.config.lastPathTemplateId);
      const defaultTemplate = nextPathTemplates.find((pathTemplate) => pathTemplate.isDefault) || nextPathTemplates[0];
      await this.saveConfig({
        ...this.config,
        lastPathTemplateId: selectedTemplate ? selectedTemplate.id : defaultTemplate.id,
        pathTemplates: nextPathTemplates,
      });
      dialog.destroy();
      onSave();
    });
  }

  private createPathTemplateRow(pathTemplate: PathTemplatePreset) {
    const row = document.createElement("div");
    row.className = "siyuan-quickadd-template-row";
    row.dataset.id = pathTemplate.id;
    row.innerHTML = `
      <label class="siyuan-quickadd-default">
        <input type="radio" name="siyuan-quickadd-default-template" data-qa="default" ${pathTemplate.isDefault ? "checked" : ""} />
        <span>${this.t("default")}</span>
      </label>
      <input class="b3-text-field" data-qa="name" value="${escapeHtml(pathTemplate.name)}" placeholder="${this.t("pathTemplateName")}" />
      <input class="b3-text-field" data-qa="pattern" value="${escapeHtml(pathTemplate.pattern)}" placeholder="${this.t("pathTemplatePattern")}" />
      <button class="b3-button b3-button--remove" data-qa="delete">${this.t("delete")}</button>
    `;

    const deleteButton = mustQuery<HTMLButtonElement>(row, "[data-qa='delete']");
    deleteButton.addEventListener("click", () => row.remove());
    return row;
  }

  private readPathTemplateRows(list: HTMLElement): PathTemplatePreset[] | null {
    const rows = Array.from(list.querySelectorAll<HTMLElement>(".siyuan-quickadd-template-row"));
    if (rows.length === 0) {
      showMessage(this.t("pathTemplateAtLeastOne"), 4000, "error");
      return null;
    }

    const pathTemplates: PathTemplatePreset[] = [];
    for (const row of rows) {
      const nameInput = mustQuery<HTMLInputElement>(row, "[data-qa='name']");
      const patternInput = mustQuery<HTMLInputElement>(row, "[data-qa='pattern']");
      const defaultInput = mustQuery<HTMLInputElement>(row, "[data-qa='default']");
      const name = nameInput.value.trim();
      const pattern = patternInput.value.trim();

      if (!name) {
        showMessage(this.t("pathTemplateNameRequired"), 4000, "error");
        nameInput.focus();
        return null;
      }

      try {
        buildDocPath({ template: pattern, title: "Test" });
      } catch (error) {
        const messageKey = getErrorMessage(error);
        showMessage(this.t(messageKey), 4000, "error");
        patternInput.focus();
        return null;
      }

      pathTemplates.push({
        id: row.dataset.id || createId(),
        name,
        pattern,
        isDefault: defaultInput.checked,
      });
    }

    if (!pathTemplates.some((pathTemplate) => pathTemplate.isDefault)) {
      pathTemplates[0].isDefault = true;
    }

    return pathTemplates;
  }

  private normalizeConfig(data: unknown): PluginConfig {
    const record = isRecord(data) ? data : {};
    const defaultPathTemplates = this.createDefaultPathTemplates();
    const storedPathTemplates = Array.isArray(record.pathTemplates)
      ? record.pathTemplates
          .map((pathTemplate) => this.normalizePathTemplate(pathTemplate))
          .filter((pathTemplate): pathTemplate is PathTemplatePreset => Boolean(pathTemplate))
      : [];
    const pathTemplates = storedPathTemplates.length > 0 ? storedPathTemplates : defaultPathTemplates;

    const oldPathTemplate = typeof record.pathTemplate === "string" ? record.pathTemplate.trim() : "";
    let lastPathTemplateId = typeof record.lastPathTemplateId === "string" ? record.lastPathTemplateId : "";
    if (oldPathTemplate) {
      const matchingTemplate = pathTemplates.find((pathTemplate) => pathTemplate.pattern === oldPathTemplate);
      if (matchingTemplate) {
        lastPathTemplateId = matchingTemplate.id;
      } else {
        pathTemplates.push({
          id: "migrated",
          name: this.t("migratedPathTemplate"),
          pattern: oldPathTemplate,
        });
        lastPathTemplateId = "migrated";
      }
    }

    if (!pathTemplates.some((pathTemplate) => pathTemplate.isDefault)) {
      pathTemplates[0].isDefault = true;
    }

    const fallbackTemplate = pathTemplates.find((pathTemplate) => pathTemplate.isDefault) || pathTemplates[0];
    if (!pathTemplates.some((pathTemplate) => pathTemplate.id === lastPathTemplateId)) {
      lastPathTemplateId = fallbackTemplate.id;
    }

    const lastNotebookId = typeof record.lastNotebookId === "string"
      ? record.lastNotebookId
      : typeof record.notebookId === "string"
        ? record.notebookId
        : "";

    return {
      lastNotebookId,
      lastPathTemplateId,
      lastTags: typeof record.lastTags === "string" ? record.lastTags : "",
      pathTemplates,
    };
  }

  private createDefaultPathTemplates(): PathTemplatePreset[] {
    return [
      {
        id: "monthly",
        name: this.t("presetMonthly"),
        pattern: DEFAULT_TEMPLATE,
        isDefault: true,
      },
      {
        id: "inbox",
        name: this.t("presetInbox"),
        pattern: "Inbox/{{Title}}",
      },
      {
        id: "daily",
        name: this.t("presetDaily"),
        pattern: "YYYY/YYYY-MM/DD/{{Title}}",
      },
    ];
  }

  private normalizePathTemplate(value: unknown): PathTemplatePreset | null {
    if (!isRecord(value) || typeof value.name !== "string" || typeof value.pattern !== "string") {
      return null;
    }

    return {
      id: typeof value.id === "string" && value.id ? value.id : createId(),
      name: value.name,
      pattern: value.pattern,
      isDefault: value.isDefault === true,
    };
  }

  private getPathTemplateById(id: string) {
    return this.config.pathTemplates.find((pathTemplate) => pathTemplate.id === id);
  }

  private getDefaultPathTemplate() {
    return this.config.pathTemplates.find((pathTemplate) => pathTemplate.isDefault) || this.config.pathTemplates[0];
  }

  private t(key: string, params: Record<string, string> = {}) {
    let text = this.i18n[key] || key;
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`\${${name}}`, value);
    }
    return text;
  }
}

function createOption(value: string, text: string) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

function mustQuery<T extends Element>(parent: ParentNode, selector: string): T {
  const element = parent.querySelector(selector);
  if (!element) {
    throw new Error(`Missing element: ${selector}`);
  }
  return element as T;
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function splitDocPath(path: string) {
  return path.split("/").filter(Boolean);
}

function parseTags(value: string) {
  const seen = new Set<string>();
  const tags: string[] = [];
  const addTag = (rawTag: string) => {
    const tag = normalizeTag(rawTag);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
  };

  let rest = value;
  for (const match of value.matchAll(/#([^#]+)#/g)) {
    addTag(match[1]);
    rest = rest.replace(match[0], ",");
  }

  for (const rawTag of rest.split(/[,，]/)) {
    addTag(rawTag);
  }

  return tags;
}

function normalizeTag(value: string) {
  return value
    .trim()
    .replace(/#/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatTagsInput(tags: string[]) {
  return tags.join(", ");
}

function formatDocPathPreview(path: string) {
  return splitDocPath(path).join("/");
}

function createId() {
  return `pt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
