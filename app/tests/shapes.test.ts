import { describe, expect, it } from 'vitest';
import { onlyShapes } from '../src/engine/shapes';

const rect = (inside: string) => onlyShapes(`<svg><rect>${inside}</rect></svg>`).slice(11, -13);

describe('a sketch that moves', () => {
  it('may move its colour, its place and its size', () => {
    for (const ok of [
      '<animate attributeName="fill" values="red;url(#sky);#fff" dur="2s" begin="0.5s" repeatCount="indefinite"/>',
      '<animateTransform attributeName="transform" type="rotate" from="0 5 5" to="360 5 5" dur="3s"/>',
      '<animateMotion path="M0 0L9 9" dur="2s" rotate="auto"/>',
    ]) expect(rect(ok)).toBe(ok);
  });

  it('can’t change where something points, what a press does or its style', () => {
    for (const what of ['href', 'xlink:href', 'HREF', ' href', 'hr&Tab;ef', '&#104;ref', 'onclick', 'style', 'class', 'id'])
      expect(rect(`<animate attributeName="${what}" to="https://example.org/a#b"/>`), what).toBe('<animate/>');
    expect(rect('<set attributeName="href" to="https://example.org"/>')).toBe('');
    expect(rect('<animateMotion dur="2s"><mpath href="https://example.org#a"/></animateMotion>')).toBe('<animateMotion dur="2s"></animateMotion>');
  });

  it('loads nothing from outside, however it is written', () => {
    for (const value of ['red;url(https://example.org/a#b)', "url(#a);url( '//example.org/a#b')", 'url(&quot;https://example.org)', 'url&lpar;https://example.org&rpar;', 'url(&Tab;https://example.org)', '&#117;rl(https://example.org)', '\\75rl(https://example.org)', "image-set('https://example.org' 1x)"])
      for (const by of ['values', 'to', 'from', 'by']) expect(rect(`<animate attributeName="fill" ${by}="${value}"/>`), value).toBe('<animate attributeName="fill"/>');
  });

  it('starts by itself and runs nothing', () => {
    expect(rect('<animate attributeName="fill" begin="a.click" onbegin="alert(1)" onend="alert(1)" to="red"/>')).toBe('<animate attributeName="fill" to="red"/>');
  });

  it('keeps ordinary signs in what is written', () => {
    expect(onlyShapes('<svg aria-label="Bread &amp; salt"><text font-family="&quot;Inter&quot;">a</text></svg>')).toBe('<svg aria-label="Bread &amp; salt"><text font-family="&quot;Inter&quot;">a</text></svg>');
  });
});
