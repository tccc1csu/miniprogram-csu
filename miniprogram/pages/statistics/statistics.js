const api=require('../../utils/api');
Page({
 data:{user:null,rows:[],loading:true,busy:false,error:'',scope:'mine',manager:false,total:{hours:0,amount:0,count:0}},
 onShow(){this.refresh();},onPullDownRefresh(){this.refresh().finally(()=>wx.stopPullDownRefresh());},
 async refresh(){this.setData({loading:true,error:''});try{
  const user=await api.user();if(!['member','minister','admin'].includes(user.role))throw new Error('教师和外部人员不计发工时');
  const rows=await api.request('/worklogs'+(this.data.scope==='mine'?'?member='+encodeURIComponent(user.id):user.role==='admin'?'':'?department='+encodeURIComponent(user.departmentId)));
  const total=rows.reduce((a,r)=>({hours:a.hours+Number(r.hours||0),amount:a.amount+Number(r.amountCents||0)/100,count:a.count+1}),{hours:0,amount:0,count:0});
  total.hours=Number(total.hours.toFixed(4));total.amount=Number(total.amount.toFixed(2));
  this.setData({user,rows,total,manager:['minister','admin'].includes(user.role)});
 }catch(e){api.fail(this,e);}finally{this.setData({loading:false});}},
 changeScope(e){this.setData({scope:e.currentTarget.dataset.scope});this.refresh();},
 async confirmation(e){if(this.submitting||this.data.loading)return;const confirmed=e.currentTarget.dataset.value==='true';
  const ids=this.data.rows.filter(r=>r.confirmed!==confirmed&&(this.data.user.role==='admin'||this.data.user.role==='minister'&&r.department_id===this.data.user.departmentId)).map(r=>r.id);
  if(!ids.length)return wx.showToast({title:'没有需要修改的记录',icon:'none'});
  this.submitting=true;this.setData({busy:true,error:''});try{const result=await api.request('/worklogs/confirmation','POST',{ids,confirmed});wx.showToast({title:'已更新 '+result.changed+' 条',icon:'none'});await this.refresh();}catch(e){api.fail(this,e);}finally{this.submitting=false;this.setData({busy:false});}
 }
});
