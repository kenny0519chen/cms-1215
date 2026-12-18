import { isBlankHtml, textToHtml } from './html.util';

describe('textToHtml', () => {
  const cases: [string, string, string][] = [
    ['keeps plain text and its line breaks', '單元一\n單元二', '單元一\n單元二'],
    ['escapes text that only looks like a tag', 'List<T> 與 a < b', 'List&lt;T&gt; 與 a &lt; b'],
    ['drops source white space around layout tags', '<ul>\r\n  <li>一</li>\r\n</ul>\n', '<ul><li>一</li></ul>'],
    ['does not double the break of <br>', '一<br>\r\n二<BR/>三', '一<br>二<BR/>三'],
    ['joins wrapped source lines with a space', '<p>cloud\n  basics</p>', '<p>cloud basics</p>'],
    ['keeps line breaks around inline tags', '<b>重點</b>\n說明', '<b>重點</b>\n說明'],
    ['leaves entities to the browser', 'R&amp;D', 'R&amp;D'],
  ];
  for (const [name, text, html] of cases) {
    it(name, () => expect(textToHtml(text)).toBe(html));
  }
});

describe('isBlankHtml', () => {
  it('is true only when nothing would be shown', () => {
    expect(['', ' ', '<p>&nbsp;</p>', '<br>'].map(isBlankHtml)).toEqual([true, true, true, true]);
    expect(['文字', '<p>文字</p>', '<img src="a.png">'].map(isBlankHtml)).toEqual([false, false, false]);
  });
});
