from unittest import TestCase
from unittest.mock import patch
import shlex
from connectors import inquire as mod


class InquiryTest(TestCase):
    def test_parse(self):
        lines=['门店：示例｜商品：拿铁｜实付总价：15元｜送达：20分钟｜评分：4.8','门店：B｜商品：未知｜价格：11']
        result=mod.food('parse', lines=lines,source='xiaomei')
        self.assertEqual(len(result),1)
        self.assertEqual(mod.food('compare',text='拿铁预算16元',rows=result)['matchCount'],1)
        self.assertIn('不要加购',mod.food('plan',text='拿铁')['prompt'])

    @patch('connectors.inquire.subprocess.run')
    def test_targeted(self,run):
        prompt="只询价，不下单。 ' ; $()" 
        run.return_value.returncode=0
        run.return_value.stdout=run.return_value.stderr=''
        self.assertTrue(mod.share('qianwen',prompt))
        cmd=shlex.split(run.call_args.args[0][-1])
        self.assertEqual(cmd[cmd.index('-p')+1],'com.aliyun.tongyi')
        self.assertEqual(cmd[-1],prompt)

    @patch('connectors.inquire.share')
    @patch('builtins.input',return_value='s')
    def test_no_sending(self,ask,share):
        self.assertEqual(mod.collect('qianwen','示例','',True),[])
        self.assertEqual(mod.collect('xiaomei','示例','',False),[])
        share.assert_not_called()
