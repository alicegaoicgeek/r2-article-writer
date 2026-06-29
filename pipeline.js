// r2-article-writer pipeline.js
// 参数化文章生产 DAG: 骨架→选句→排序→组装→命名→评审→贴图→封面
export const meta = {
  name: 'r2-article-pipeline',
  description: '参数化文章生产: 主题+素材+章节 → 定稿+评分+贴图+封面',
  phases: [
    { title: 'Step1 骨架', detail: 'course-planner → skeleton.json' },
    { title: 'Step2 选句', detail: 'parallel agents → sentences/' },
    { title: 'Step3 排序', detail: 'logic → ordered/' },
    { title: 'Step4 组装', detail: 'huashu-bookwriter + r2-academic → draft' },
    { title: 'Step5 命名', detail: 'renminribao-naming' },
    { title: 'Step6 评审', detail: 'G1(3)→G2(1)→G3(3)→G4(1)→ACCEPT' },
    { title: 'Step7 贴图', detail: 'r2-poster → poster.png' },
    { title: 'Step8 封面', detail: 'cover-replica-assistant → cover.png' },
  ],
}

const TOPIC    = args.topic    || '未指定主题'
const AUDIENCE = args.audience || '技术读者'
const CHS_RAW  = args.chapters || '§01开头 §02问题 §03方法 §04案例 §05结尾'
const M        = args.materials || []
const COVER    = args.coverStyle || '1'
const OUT      = args.output || '/Users/gaoyuan/tmp/0528/t1/pipeline-output'
const SKEL     = OUT + '/skeleton.json'
const SENT     = OUT + '/sentences'
const ORD      = OUT + '/ordered'
const DRAFT    = OUT + '/article-draft.md'

if (M.length === 0) {
  log('⚠️ 未指定素材路径。请通过 args.materials 传入。')
}

// ============================================================
// Step 1: 骨架
// ============================================================
phase('Step1 骨架')
const sk = await agent(
  'Skill({skill: "course-planner"})。阅读素材产出章节骨架。\n' +
  '文章主题: ' + TOPIC + '。面向读者: ' + AUDIENCE + '。\n' +
  '章节结构: ' + CHS_RAW + '。\n' +
  '素材: ' + M.join(' ') + '\n' +
  '输出 {title, chapters:[{id,title,claim}], logicChain}。Write 到 ' + SKEL,
  { label: '骨架', schema: { type:'object', properties:{chapters:{type:'array'},logicChain:{type:'string'}}, required:['chapters','logicChain'] } }
)
const chs = sk?.chapters || []
log('产出 ' + chs.length + ' 章: ' + chs.map(c=>c.title).join(', '))
log('⏸️ 骨架已产出。继续Step2。')

// ============================================================
// Step 2: 选句 (每章并行)
// ============================================================
phase('Step2 选句')
const sel = await pipeline(chs, async (_prev, ch, _i) => {
  const id = String(ch.id)
  const r = await agent(
    '本章主张: ' + (ch.claim||'') + '。\n' +
    '从素材四件套选 15-25 句支撑本章主张的原文句子。\n' +
    '类型: 主张句1-2, 证据句3-5, 案例句3-5, 金句2-4, 桥接句1-2, 定义句2-3。\n' +
    '逐字复制原文。每句标注出处(文件名+行号)。不概括。不写新句。不确定就跳过。\n' +
    '素材: ' + M.join(' ') + '。\n' +
    '输出 {chapterId, sentences:[{text,source,role}], count}。Write 到 ' + SENT + '/' + id.replace(/§/g,'') + '.json',
    { label: '选句§'+id, schema: { type:'object', properties:{sentences:{type:'array'},count:{type:'number'}}, required:['sentences','count'] } }
  )
  if (!r || r.count < 10) { log('§'+id+' 选句不足'); return null }
  log('§'+id+': '+r.count+'句')
  return r
})
log('Step2: ' + sel.filter(Boolean).length + '/' + chs.length + ' 章完成')

// ============================================================
// Step 3: 排序
// ============================================================
phase('Step3 排序')
await pipeline(chs, async (_prev, ch) => {
  const id = String(ch.id).replace(/§/g,'')
  await agent(
    'Skill({skill: "logic"})。读取 ' + SENT + '/' + id + '.json。\n' +
    '按论证逻辑排序句子: 主张→定义→证据→案例→金句→桥接。不写新句。不改写。\n' +
    'Write 排序结果到 ' + ORD + '/' + id + '.md。每句一行，保留出处。',
    { label: '排序§'+id }
  )
  return id
})
log('Step3 完成')

// ============================================================
// Step 4: 组装+精简
// ============================================================
phase('Step4 组装精简')
await agent(
  'Skill({skill: "huashu-bookwriter"})。Skill({skill: "r2-academic-writing"})。\n' +
  '读取 ' + ORD + '/ 下所有排序文件。组装为完整文章。\n' +
  '铁律: 内容句全来自排序文件。只加最小连接词+## §0N标题+分段。不写新句。\n' +
  '风格过滤: 句长>25字拆。禁用词删。每章补桥接。每章补出处。\n' +
  'Write 到 ' + DRAFT,
  { label: '组装' }
)
// S4 门禁
const s4 = await agent(
  'Bash 扫描 ' + DRAFT + ': 1.grep禁用词14组 2.python3句长抽样 3.逐章桥接。{allPassed}',
  { label: 'S4门禁', schema: { type:'object', properties:{allPassed:{type:'boolean'}}, required:['allPassed'] } }
)
if (!s4?.allPassed) { log('Step4 REJECT'); return { status:'REJECT', step:'Step4' } }
log('Step4 PASSED')

// ============================================================
// Step 5: 命名
// ============================================================
phase('Step5 命名')
const title = await agent(
  'Skill({skill: "renminribao-naming"})。为 ' + DRAFT + ' 起标题。断言句。',
  { label: '命名' }
)
log('标题: ' + (title||'').substring(0,80))

// ============================================================
// Step 6: 评审
// ============================================================
phase('Step6 评审')

// Phase I: 机械检查 3并行
const [rf, tr, st] = await parallel([
  () => agent('RedFlags10项检查 ' + DRAFT + '。Bash grep。{checks:[{id,pass,evidence}],allPassed}', { label:'RedFlags', schema:{type:'object',properties:{allPassed:{type:'boolean'}},required:['allPassed']} }),
  () => agent('抽5主张句 ' + DRAFT + ' grep素材池验证。{samples:[],traceable:N,untraceable:N,allPassed}', { label:'溯源', schema:{type:'object',properties:{allPassed:{type:'boolean'}},required:['allPassed']} }),
  () => agent('风格量化 ' + DRAFT + ':句长/禁用词/第一人称/桥接。{over25Count,forbiddenWords:{anyHit},anyChapterZero,allPassed}', { label:'风格', schema:{type:'object',properties:{allPassed:{type:'boolean'}},required:['allPassed']} }),
])
const g1 = rf?.allPassed && tr?.allPassed && st?.allPassed
log('G1:' + (g1?'PASSED':'REJECT'))
if (!g1) return { status:'REJECT', gate:'G1', redFlags:rf, trace:tr, style:st }

// Phase II: 评审 4并行
const [mini, ah, gp, l] = await parallel([
  () => agent('Skill({skill:"course-reviewer"})。Mini-QC 逐章×5项。' + DRAFT + '。{chapters:[],allPassed}', { label:'Mini-QC', schema:{type:'object',properties:{allPassed:{type:'boolean'}},required:['allPassed']} }),
  () => agent('Skill({skill:"course-reviewer"})。A-H好课轨 8维1-10分。每分必有引用。均分≥9.0。' + DRAFT + '。{scores:[{dim,score,quote}],avg,allPassed}', { label:'A-H', schema:{type:'object',properties:{allPassed:{type:'boolean'},avg:{type:'number'}},required:['allPassed','avg']} }),
  () => agent('Skill({skill:"r2-academic-writing"})。G\'学术轨 5维1-10分。每分必有引用。均分≥9.0。' + DRAFT + '。{scores:[],avg,allPassed}', { label:'G\'', schema:{type:'object',properties:{allPassed:{type:'boolean'},avg:{type:'number'}},required:['allPassed','avg']} }),
  () => agent('Skill({skill:"logic"})。L逻辑轨 5维1-10分。每分必有引用。均分≥9.0。' + DRAFT + '。{scores:[],avg,allPassed}', { label:'L轨', schema:{type:'object',properties:{allPassed:{type:'boolean'},avg:{type:'number'}},required:['allPassed','avg']} }),
])
const g2 = mini?.allPassed
const g3 = ah?.allPassed && gp?.allPassed && l?.allPassed
log('G2:'+(g2?'PASSED':'REJECT')+' G3:'+(g3?'PASSED':'REJECT')+' A-H:'+(ah?.avg||'?')+' G\':'+(gp?.avg||'?')+' L:'+(l?.avg||'?'))
if (!g2 || !g3) return { status:'REJECT', gate:!g2?'G2':'G3', ah:ah?.avg, gp:gp?.avg, l:l?.avg }

// Phase III: 审计
const audit = await agent(
  '审计 PhaseII。A-H/G\'/L 各抽1条核验引用真实性。' + DRAFT +
  '。A-H:'+JSON.stringify((ah?.scores||[]).slice(0,2))+
  '。G\':'+JSON.stringify((gp?.scores||[]).slice(0,2))+
  '。L:'+JSON.stringify((l?.scores||[]).slice(0,2)),
  { label:'审计', schema:{type:'object',properties:{allPassed:{type:'boolean'}},required:['allPassed']} }
)
const g4 = audit?.allPassed
log('G4:'+(g4?'PASSED':'REJECT'))
if (!g4) return { status:'REJECT', gate:'G4' }

const score = ((ah?.avg||0)+(gp?.avg||0)+(l?.avg||0))/3
log('ACCEPTED ' + score.toFixed(1))
log('文章: ' + DRAFT)

// ============================================================
// Step 7-8: 贴图 + 封面 (由 Agent 在后处理中执行)
// ============================================================
phase('Step7-8 贴图+封面')
log('📝 文章定稿: ' + DRAFT)
log('📐 贴图: 用 r2-poster skill 处理 ' + DRAFT)
log('🎨 封面: 用 cover-replica-assistant skill，风格' + COVER)
log('→ 由主 Agent 读取 ' + DRAFT + ' 后分别调用 r2-poster 和 cover-replica-assistant')

return {
  status: 'ACCEPT',
  draft: DRAFT,
  title: title,
  score: { ah: ah?.avg, gp: gp?.avg, l: l?.avg, composite: score.toFixed(1) },
  nextSteps: [
    'r2-poster: 从 ' + DRAFT + ' 生成3:4贴图',
    'cover-replica-assistant style-' + COVER + ': 从 ' + DRAFT + ' 生成公众号大封面'
  ]
}
