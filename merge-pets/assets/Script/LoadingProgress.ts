import { _decorator, Component } from 'cc';
import { GameApp } from '../scripts/ui/GameApp';

const { ccclass, property } = _decorator;

/**
 * 场景入口仍绑定此类名；启动后挂上 GameApp 进入合萌宠主链。
 * （保留 property 以免旧场景序列化丢引用报错）
 */
@ccclass('LoadingProgress')
export class LoadingProgress extends Component {
  @property
  barLoading: unknown = null;

  @property
  textLoading: unknown = null;

  start() {
    if (!this.getComponent(GameApp)) {
      this.addComponent(GameApp);
    }
  }
}
