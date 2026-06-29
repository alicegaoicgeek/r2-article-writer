---
name: r2-article-writer
description: R2 文章写作流水线——骨架→选句→排序→组装→命名→评审→贴图→封面，端到端自动化。输入主题+素材路径+章节结构，输出定稿文章+评分+贴图+封面。触发词：写文章、文章写作、r2-article、动态工作流写作、流水线写作。
---

# R2 Article Writer

端到端文章生产流水线。输入主题和素材，输出定稿 + 贴图 + 封面。

## 速查

```
用户(主题+素材) → Workflow(pipeline.js)
  → Step1 骨架 → Step2 选句(8并行) → Step3 排序 → Step4 组装 → Step5 命名
  → Step6 评审(G1→G2→G3→G4→ACCEPT)
  → Step7 贴图(r2-poster) → Step8 封面(cover-replica-assistant)
```

## 工作流

### Step 0: 收集输入

向用户收集：
1. **文章主题**（一句话）
2. **目标读者**（如：芯片验证工程师）
3. **素材路径**（Markdown 文件、四件套目录等，空格分隔）
4. **章节结构**（如：§01开头 §02问题 §03方法 §04案例 §05结尾）
5. **封面风格**（1-7，默认 1=Swiss Editorial）

### Step 1: 启动 Workflow

调用 `pipeline.js`，传入用户参数：

```js
Workflow({ scriptPath: '.claude/skills/r2-article-writer/pipeline.js', args: {
  topic: '四渡赤水 × r2-debug',
  audience: '芯片验证工程师',
  chapters: '§01背景 §02问题 §03方法 §04案例 §05总结',
  materials: ['/path/to/note1.md', '/path/to/4piece/痛点.md'],
  coverStyle: '1'
}})
```

### Step 2-6: 文章生产

Workflow 自动跑完整 DAG：
- **Step1 骨架**: `Skill({skill: "course-planner"})` → skeleton.json
- **Step2 选句**: 8 agents parallel，每章从素材选 15-25 句原文
- **Step3 排序**: `Skill({skill: "logic"})` 按论证逻辑排序
- **Step4 组装**: `Skill({skill: "huashu-bookwriter"})` + `Skill({skill: "r2-academic-writing"})`
- **Step5 命名**: `Skill({skill: "renminribao-naming"})`
- **Step6 评审**: G1(RedFlags+溯源+风格)→G2(Mini-QC)→G3(A-H+G'+L)→G4(审计)→ACCEPT

### Step 7: 生成贴图

文章 ACCEPT 后，调用 `r2-poster` skill 生成 3:4 贴图。

### Step 8: 生成封面

调用 `cover-replica-assistant` skill，按用户选择的风格生成公众号大封面。

### 交付

```
pipeline-output/
├── skeleton.json
├── sentences/
├── ordered/
├── article-draft.md       ← 最终文章
├── poster.png             ← 3:4 贴图
└── cover.png              ← 公众号大封面
```

## Skill 调用链

本 skill 在工作流中调用以下子 skill：

| 步骤 | 调用方式 |
|------|---------|
| 骨架 | `agent('Skill({skill: "course-planner"})')` |
| 排序 | `agent('Skill({skill: "logic"})')` |
| 组装 | `agent('Skill({skill: "huashu-bookwriter"}). Skill({skill: "r2-academic-writing"})')` |
| 命名 | `agent('Skill({skill: "renminribao-naming"})')` |
| 评审 | `agent('Skill({skill: "course-reviewer"})')` |
| 贴图 | Agent 调用 `r2-poster` skill |
| 封面 | Agent 调用 `cover-replica-assistant` skill |
