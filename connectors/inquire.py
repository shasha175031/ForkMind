"""Android 辅助询价。只尝试向指定 App 分享询价文字，绝不点击屏幕。"""
import argparse
import json
from pathlib import Path
import shlex
import subprocess
import sys

if __package__:
    from . import android
else:
    import android

ROOT = Path(__file__).resolve().parents[1]
JS = """
const f=require('./web/core.js');
const p=JSON.parse(require('fs').readFileSync(0,'utf8'));
try{
  if (p.op==='plan') console.log(JSON.stringify(f.plan(p.text)));
  if (p.op==='parse') {
    const found=[];
    for(const line of p.lines){
      try{
        const data=f.extract(line);
        if (data.shop && data.item && data.total) found.push(f.quote({...data,source:p.source}));
      }catch{}
    }
    console.log(JSON.stringify(found.slice(0,3)));
  }
  if (p.op==='compare') console.log(JSON.stringify(f.compare(p.text,p.rows)));
}catch(e){console.log(JSON.stringify({error:e.message}));}
"""


def food(op, **kwargs):
    result = subprocess.run(['node', '-e', JS], cwd=ROOT, text=True, capture_output=True,
                            input=json.dumps(dict(op=op, **kwargs)), check=True, timeout=10)
    data = json.loads(result.stdout)
    if isinstance(data, dict) and 'error' in data:
        raise ValueError(data['error'])
    return data


def share(source, prompt, serial=''):
    # Only use a package-targeted text share, no tap, no fallback to other recipients.
    package = android.APPS[source][1]
    args = ['am', 'start', '-a', 'android.intent.action.SEND', '-t', 'text/plain',
            '-p', package, '--es', 'android.intent.extra.TEXT', prompt]
    cmd = ['adb'] + (['-s', serial] if serial else [])
    result = subprocess.run(cmd + ['shell', shlex.join(args)], text=True, capture_output=True,
                            stdin=subprocess.DEVNULL, timeout=15)
    return not (result.returncode or 'Error' in result.stdout + result.stderr
                or 'Exception' in result.stdout + result.stderr)


def collect(source, prompt, serial, allow_share):
    title = android.APPS[source][0]
    print(f'\n【{title}】请先核对账号、配送区域及询价内容。')
    if allow_share:
        ok = input(f'输入“分享给{title}”才会把上文发送至该 App。回车改用手动粘贴，s 跳过：').strip()
        if ok == 's':
            return []
        if ok == '分享给'+title:
            if share(source, prompt, serial):
                print('已尝试定向分享。请在手机确认是否进入正确对话，避免重复发送。')
            else:
                print('该 App 可能不支持文字分享，请手动粘贴询价词。')
    if input('在手机完成询价，等报价显示后回车读取当前屏幕。输入 s 跳过：').strip():
        return []
    labels = android.quote_lines(android.read_screen(serial), source)
    candidates = food('parse', source=source, lines=labels)
    if not candidates:
        print('没有识别出一行内同时包含门店、商品、实付总价的回复。请对照手机，在网页版手填。')
    accepted = []
    for row in candidates:
        print(json.dumps(row, ensure_ascii=False))
        if input('与平台原文一致、含各项费用且无个人信息？输入 y 收录，回车跳过：').strip()=='y':
            accepted.append(row)
    return accepted


def main():
    p = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    p.add_argument('--source', choices=['xiaomei','qianwen','both'], default='both')
    p.add_argument('--serial', default='')
    p.add_argument('--share', action='store_true', help='逐个询问是否向手机上指定的 App 分享文本')
    p.add_argument('--out', type=Path, help='仅保存核实的候选和需求，文件须不存在，供网页导入')
    args = p.parse_args()
    text = input('输入餐品需求，例如「鸡腿饭，预算25元，30分钟内到」。不要包含地址、手机号等信息：').strip()
    if not text.isprintable():
        raise ValueError('只支持可打印文字。')
    prompt = food('plan', text=text)['prompt']
    print('\n请核对询价词，勿发送个人信息。若平台未提供只询价模式，请手工查看候选。\n'+prompt)
    rows = []
    for key in (android.APPS if args.source=='both' else [args.source]):
        try:
            rows.extend(collect(key, prompt, args.serial, args.share))
        except (OSError, subprocess.SubprocessError, ValueError) as err:
            print(str(err) if isinstance(err, ValueError) else '此渠道暂不可用，继续处理其他渠道。')
    if not rows:
        print('未收录到可核实的候选，未保存文件。')
        return 0
    data = food('compare', text=text, rows=rows)
    for item in data['items']:
        print(android.APPS[item['source']][0], item['shop'],item['item'], '¥%.2f'%item['total'],
              ' / '.join(item['reasons']) or '符合数值条件')
    if args.out:
        with args.out.open('x',encoding='utf-8') as file:
            json.dump({'request':text,'rows':rows},file,ensure_ascii=False,indent=2)
        print('已保存，可在网页「真实比价」导入。')
    return 0


if __name__=='__main__':
    try:
        sys.exit(main())
    except (KeyboardInterrupt, EOFError):
        sys.exit('已退出。')
    except FileExistsError:
        sys.exit('文件已存在，未覆盖。')
    except ValueError as err:
        sys.exit(str(err))
    except (OSError, subprocess.SubprocessError):
        sys.exit('请检查 Node.js、ADB 和输出路径。')
