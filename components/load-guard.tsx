import {Component,ReactNode} from 'react';

/** 화면 조각을 못 받았을 때 전체가 까맣게 비지 않게 막는다. 자동으로 다시 여는 일은 index.html 이 한다. */
export class LoadGuard extends Component<{children:ReactNode},{bad:boolean}>{
  state={bad:false};
  static getDerivedStateFromError(){return {bad:true}}
  render(){return this.state.bad?<div className="empty"><p>화면을 불러오지 못했어요.</p><button className="retry" onClick={()=>location.reload()}>다시 불러오기</button></div>:this.props.children}
}
