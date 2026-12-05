import { LegalLayout, LegalSection, LegalList, SUPPORT_EMAIL } from './LegalLayout'
import { useLocale } from '@/contexts/LocaleContext'

const LAST_UPDATED_ZH = '2026 年 6 月 23 日'
const LAST_UPDATED_EN = 'June 23, 2026'

export default function Terms() {
  const { locale, t } = useLocale()
  const isEn = locale === 'en'

  if (isEn) {
    return (
      <LegalLayout title={t('legal.termsTitle')} lastUpdated={LAST_UPDATED_EN}>
        <LegalSection heading="1. About the service">
          <p>
            CocoCV provides resume parsing, structured editing, AI-assisted drafting, live preview, quality checks, and PDF export. By using CocoCV, you agree to these terms.
          </p>
        </LegalSection>

        <LegalSection heading="2. Accounts & login">
          <p>
            You may sign in with email or a supported third-party provider such as Google. You are responsible for keeping your credentials safe and for activity under your account. Contact us if you notice unauthorized access.
          </p>
        </LegalSection>

        <LegalSection heading="3. Your content">
          <p>You retain full rights and responsibility for all resume data you upload, enter, or generate. You confirm that:</p>
          <LegalList
            items={[
              'Your information is accurate, lawful, and does not infringe third-party rights.',
              'You will not upload unlawful, fraudulent, defamatory, or malicious content.',
              'You verify the accuracy of your own resume; CocoCV does not endorse or verify claims.',
            ]}
          />
        </LegalSection>

        <LegalSection heading="4. Acceptable use">
          <p>When using CocoCV, you agree not to:</p>
          <LegalList
            items={[
              'Scrape, overload, or disrupt the service through automated traffic.',
              'Bypass authentication or access other users’ accounts or unauthorized data.',
              'Use the service for anything prohibited by applicable law.',
            ]}
          />
        </LegalSection>

        <LegalSection heading="5. AI-generated drafts">
          <p>
            CocoCV uses third-party language models to suggest phrasing and structure. AI output is a draft and may contain mistakes or invented details. Review and verify everything before sending; we are not responsible for hiring outcomes.
          </p>
        </LegalSection>

        <LegalSection heading="6. Intellectual property">
          <p>
            CocoCV’s software, interface, and branding belong to their respective owners. Your resume content belongs to you; you grant us a limited license to store, process, and render it solely to run the features you use.
          </p>
        </LegalSection>

        <LegalSection heading="7. Changes & termination">
          <p>
            We may update, adjust, or discontinue features over time. We may suspend or end access if these terms are violated, and you may stop using the service or delete your account at any time.
          </p>
        </LegalSection>

        <LegalSection heading="8. Disclaimers">
          <p>
            The service is provided “as is” without warranties of uninterrupted availability, error-free operation, or fitness for a specific purpose. To the extent permitted by law, we are not liable for indirect or consequential damages.
          </p>
        </LegalSection>

        <LegalSection heading="9. Limitation of liability">
          <p>
            To the maximum extent permitted by applicable law, our total liability under these terms will not exceed the fees you actually paid to us in the 12 months preceding the claim (zero for free use).
          </p>
        </LegalSection>

        <LegalSection heading="10. Updates to these terms">
          <p>
            We may revise these terms from time to time. Material changes will be announced through in-app notices or other reasonable channels. Continued use after updates means you accept the revised terms.
          </p>
        </LegalSection>

        <LegalSection heading="11. Contact">
          <p>
            Questions about these terms? Reach us at{' '}
            <a className="text-brand hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </LegalSection>
      </LegalLayout>
    )
  }

  return (
    <LegalLayout title={t('legal.termsTitle')} lastUpdated={LAST_UPDATED_ZH}>
      <LegalSection heading="1. 服务说明">
        <p>
          CocoCV（以下简称“本服务”）是一款面向中文求职场景的 AI 简历工具，提供自然语言生成、简历解析、结构化编辑、AI 对话式修改、实时预览、简历质量分析与 PDF 导出等功能。您使用本服务即表示已阅读、理解并同意本条款的全部内容。
        </p>
      </LegalSection>

      <LegalSection heading="2. 账户与登录">
        <p>
          您可通过邮箱注册或第三方账号（如 Google）登录本服务。您有责任妥善保管账户凭据，并对账户下发生的所有活动负责。如发现账户被未授权使用，请及时联系我们。
        </p>
      </LegalSection>

      <LegalSection heading="3. 用户内容与责任">
        <p>您对自己上传、输入或生成的简历内容（包括个人信息、工作经历、教育背景等）拥有全部权利并承担全部责任。您承诺：</p>
        <LegalList
          items={[
            '您填写的信息真实、合法，且不侵犯任何第三方权利；',
            '您不会上传违法、虚假、诽谤或含有恶意代码的内容；',
            '您理解简历内容的真实性由您本人保证，本服务不对其准确性背书。',
          ]}
        />
      </LegalSection>

      <LegalSection heading="4. 可接受使用">
        <p>使用本服务时，您不得：</p>
        <LegalList
          items={[
            '以自动化手段大规模抓取、攻击或干扰服务正常运行；',
            '试图绕过认证、访问他人账户或未授权数据；',
            '将本服务用于任何违反所在地法律法规的用途。',
          ]}
        />
      </LegalSection>

      <LegalSection heading="5. AI 生成内容">
        <p>
          本服务借助第三方大语言模型生成简历文本与建议。AI 生成的内容可能存在不准确、不完整或不适用的情形，仅供参考。您应在采用前自行核对、编辑与确认。本服务不对 AI 生成内容导致的任何求职结果承担责任。
        </p>
      </LegalSection>

      <LegalSection heading="6. 知识产权">
        <p>
          本服务的软件、界面、设计与品牌标识归本服务及其权利人所有。您通过本服务创建的简历内容归您所有；为提供功能所必需，您授予本服务在服务范围内存储、处理与展示该内容的有限许可。
        </p>
      </LegalSection>

      <LegalSection heading="7. 服务变更与终止">
        <p>
          我们可能不时更新、调整或停止部分功能。若您违反本条款，我们有权限制或终止您对本服务的访问。您也可随时停止使用并注销账户。
        </p>
      </LegalSection>

      <LegalSection heading="8. 免责声明">
        <p>
          本服务按“现状”提供，不对其不中断、无错误或完全满足您的特定需求作出保证。在法律允许的范围内，我们不对因使用或无法使用本服务而产生的间接、附带或后果性损失负责。
        </p>
      </LegalSection>

      <LegalSection heading="9. 责任限制">
        <p>
          在适用法律允许的最大范围内，本服务就本条款及您使用本服务所承担的累计责任，不超过您在主张产生前 12 个月内就本服务实际支付的费用（若为免费使用则以零计）。
        </p>
      </LegalSection>

      <LegalSection heading="10. 条款修订">
        <p>
          我们可能不时修订本条款。重大变更将通过站内提示或其他合理方式告知。修订后您继续使用本服务，即视为接受更新后的条款。
        </p>
      </LegalSection>

      <LegalSection heading="11. 联系我们">
        <p>
          如对本条款有任何疑问，请通过{' '}
          <a className="text-brand hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>{' '}
          与我们联系。
        </p>
      </LegalSection>
    </LegalLayout>
  )
}
