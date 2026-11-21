// @vitest-environment jsdom
/**
 * PDF 预览守卫「先修复再渲染」回归（2026-07-18,复发根治)。
 *
 * 复发场景:loadedResumes 某写入路径漏 canonical 转换 → resumeData 缺
 * menuSections 等字段 → 旧守卫直接报「当前简历数据格式不支持 PDF 预览」。
 * 修复后:renderResumePdfPreview 守卫前先过 toCanonicalResumeData 自愈。
 * 本测试用匿名合成样本直测生产函数(非复制品)。
 */
import { describe, expect, it } from "vitest";

import {
  isWorkspaceResumeData,
  toCanonicalResumeData,
} from "./CocoChat";

const createSyntheticSample = (): Record<string, any> => ({
  id: "r1",
  title: "张三-后端开发",
  templateId: null,
  templateType: "latex",
  basic: {
    name: "张三",
    title: "后端开发工程师",
    email: "example@cococv.cn",
    phone: "13800138000",
    location: "深圳",
  },
  education: [
    {
      id: "edu_1",
      school: "示例大学",
      major: "计算机科学与技术",
      degree: "本科",
      startDate: "2022-09",
      endDate: "2026-06",
      description: "<p>主修数据结构与操作系统</p>",
      visible: true,
    },
  ],
  experience: [
    {
      id: "exp_1",
      company: "星云科技有限公司",
      position: "后端开发实习生",
      date: "2025.06 - 2025.10",
      details: "<ul><li><p>参与核心服务拆分与多级缓存落地</p></li></ul>",
      visible: true,
    },
  ],
  projects: [
    {
      id: "proj_1",
      name: "分布式任务调度系统",
      role: "核心开发者",
      date: "2024.09 - 2025.01",
      description: "<ul><li><p>实现高可用延迟任务调度引擎</p></li></ul>",
      visible: true,
    },
  ],
  openSource: [],
  awards: [],
  customData: {},
  selfEvaluation: "",
  skillContent: "<p>Go / Python / MySQL / Redis</p>",
  activeSection: "basic",
  draggingProjectId: null,
  menuSections: [
    { id: "basic", title: "基本信息", icon: "👤", enabled: true, order: 0 },
    { id: "education", title: "教育经历", icon: "🎓", enabled: true, order: 1 },
    { id: "experience", title: "实习经历", icon: "💼", enabled: true, order: 2 },
    { id: "projects", title: "项目经历", icon: "🚀", enabled: true, order: 3 },
    { id: "skills", title: "专业技能", icon: "⚡", enabled: true, order: 4 },
  ],
  globalSettings: {},
});

describe("PDF 预览守卫 · 先修复再渲染(synthetic fixture)", () => {
  it("完整工作台格式直接通过守卫,且原样返回(不二次转换)", () => {
    const full = createSyntheticSample();
    expect(isWorkspaceResumeData(full)).toBe(true);
    const canonical = toCanonicalResumeData(full, "r1", "张三");
    expect(canonical).toBe(full); // 引用相等 = 未走 normalize,无二次包 <p> 损耗
  });

  it("缺 menuSections(复发场景)→ 旧守卫拒绝,修复后能自愈通过", () => {
    const degraded = createSyntheticSample();
    delete degraded.menuSections;
    // 旧行为:这里直接报「不支持」
    expect(isWorkspaceResumeData(degraded)).toBe(false);
    // 新行为:先修复
    const repaired = toCanonicalResumeData(degraded, "r1", "张三");
    expect(isWorkspaceResumeData(repaired)).toBe(true);
  });

  it("修复不丢内容:经历/教育/项目条数与姓名保持", () => {
    const original = createSyntheticSample();
    const degraded = createSyntheticSample();
    delete degraded.menuSections;
    const repaired = toCanonicalResumeData(degraded, "r1", "张三") as Record<
      string,
      any
    >;
    expect(repaired.basic?.name).toBe(original.basic?.name);
    expect(repaired.experience?.length).toBe(original.experience.length);
    expect(repaired.education?.length).toBe(original.education.length);
    expect(repaired.projects?.length).toBe(original.projects.length);
  });

  it("多字段同时缺失(后端精简结构形态)也能修复通过", () => {
    const full = createSyntheticSample();
    const minimal: Record<string, any> = {
      basic: full.basic,
      experience: full.experience,
      // 缺 education / projects / menuSections —— 精简回包常见形态
    };
    expect(isWorkspaceResumeData(minimal)).toBe(false);
    const repaired = toCanonicalResumeData(minimal, "r1", "张三");
    expect(isWorkspaceResumeData(repaired)).toBe(true);
    expect((repaired as Record<string, any>).experience?.length).toBe(
      full.experience.length,
    );
  });
});
