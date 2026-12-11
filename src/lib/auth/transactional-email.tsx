import { Button, Container, Head, Heading, Html, Img, Preview, Section, Text, render } from 'react-email';
import type { CSSProperties } from 'react';

type TransactionalEmailProps = {
  subject: string;
  preview: string;
  link: string;
  heading: string;
  body: string[];
  action: string;
  detail?: string;
  timing?: string;
  help: string;
};

// Direction B colors are inlined because mail clients do not share the portal CSS.
const palette = {
  canvas: '#F2F5F4',
  paper: '#FFFFFF',
  ink: '#111517',
  secondary: '#3F464B',
  meta: '#5E666B',
  line: '#ECEEEF',
  tint: '#E8F3F1',
  teal: '#0B6E69',
};
const fontFamily = 'Inter, Arial, sans-serif';
const copy: CSSProperties = { margin: '0 0 12px', color: palette.secondary, fontSize: 16, lineHeight: '24px' };
const heading: CSSProperties = { margin: '0 0 16px', color: palette.ink, fontSize: 26, lineHeight: '32px', fontWeight: 700 };
const note: CSSProperties = { margin: '0 0 12px', color: palette.meta, fontSize: 14, lineHeight: '21px', whiteSpace: 'pre-line' };
const action: CSSProperties = {
  display: 'inline-block',
  boxSizing: 'border-box',
  backgroundColor: palette.teal,
  borderRadius: 10,
  color: palette.paper,
  padding: '14px 20px',
  fontSize: 15,
  lineHeight: '20px',
  fontWeight: 700,
  textDecoration: 'none',
};

function TransactionalEmail({ subject, preview, link, heading: title, body, action: label, detail, timing, help }: TransactionalEmailProps) {
  const logo = new URL('/images/nevora-wordmark.png', link).href;
  return (
    <Html lang="en">
      <Head><title>{subject}</title></Head>
      <body style={{ margin: 0, backgroundColor: palette.canvas, fontFamily }}>
        <Preview>{preview}</Preview>
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
          <tbody>
            <tr>
              <td style={{ padding: '24px 12px', fontFamily }}>
                <Container style={{ maxWidth: 544, width: '100%', tableLayout: 'fixed', margin: '0 auto', backgroundColor: palette.paper, borderRadius: 22 }}>
                  <Section style={{ backgroundColor: palette.paper, borderTop: `4px solid ${palette.teal}`, borderBottom: `1px solid ${palette.line}`, borderRadius: '22px 22px 0 0', padding: '20px 24px' }}>
                    <Img src={logo} width={126} height={17} alt="NEVORA" style={{ display: 'block', fontFamily, color: palette.ink }} />
                  </Section>
                  <Section style={{ padding: 24, overflowWrap: 'anywhere' }}>
                    <Heading as="h1" style={heading}>{title}</Heading>
                    {body.map((paragraph) => <Text key={paragraph} style={copy}>{paragraph}</Text>)}
                    <Section style={{ margin: '20px 0 16px' }}>
                      <Button href={link} style={action}>{label}</Button>
                    </Section>
                    {detail && <Text style={{ ...copy, padding: '10px 12px', backgroundColor: palette.tint, borderRadius: 10, fontSize: 14, fontWeight: 600 }}>{detail}</Text>}
                    {timing && <Text style={note}>{timing}</Text>}
                    <Text style={{ ...note, marginBottom: 0 }}>{help}</Text>
                  </Section>
                </Container>
              </td>
            </tr>
          </tbody>
        </table>
      </body>
    </Html>
  );
}

export async function renderTransactionalEmail(props: TransactionalEmailProps) {
  const { heading, body, action, link, detail, timing, help } = props;
  const text = [heading, ...body, action, link, detail, timing, help].filter(Boolean).join('\n\n');
  const html = await render(<TransactionalEmail {...props} />);
  return { subject: props.subject, text, html };
}

export function emailActionDeadline(expiresAt: string) {
  const date = new Date(expiresAt);
  if (!Number.isFinite(date.getTime())) throw Error('Invalid account email expiry');
  const time = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/New_York',
  }).format(date);
  return `This link works once. Use it by ${time} ET.`;
}
