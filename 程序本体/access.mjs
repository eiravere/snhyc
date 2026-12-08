export const permissionDefinitions=[
  {key:'users.delete',label:'彻底删除普通用户及关联数据',group:'用户管理'},
  {key:'anchors.delete',label:'彻底删除主播及关联数据',group:'主播管理'},
  {key:'gifts.delete',label:'彻底删除礼物及关联领取记录',group:'礼物管理'},
  {key:'users.read',label:'查看用户',group:'用户管理'}, {key:'users.write',label:'编辑、停用普通用户',group:'用户管理'},
  {key:'anchors.read',label:'查看主播',group:'主播管理'}, {key:'anchors.write',label:'添加、编辑和停用主播',group:'主播管理'},
  {key:'gifts.read',label:'查看礼物',group:'礼物管理'}, {key:'gifts.write',label:'编辑礼物、上下架及领取次数',group:'礼物管理'},
  {key:'claims.read',label:'查看领取单和地址',group:'领取管理'}, {key:'claims.ship',label:'确认发货',group:'领取管理'},
  {key:'audit.read',label:'查看操作记录',group:'操作记录'}
];
export const allPermissions=permissionDefinitions.map(item=>item.key);
export const isManager=user=>['admin','founder'].includes(user?.role)&&!user?.is_demo;
export function accessFor(db,id) {
  const user=db.prepare('SELECT role FROM users WHERE id=?').get(id);
  if(!user)return {role:'user',permissions:[]};
  if(db.prepare('SELECT user_id FROM platform_founder WHERE singleton=1 AND user_id=?').get(id))return {role:'founder',permissions:[...allPermissions]};
  if(user.role!=='admin')return {role:'user',permissions:[]};
  let permissions=[];try{permissions=JSON.parse(db.prepare('SELECT permissions_json FROM admin_permissions WHERE user_id=?').get(id)?.permissions_json||'[]');}catch{}
  return {role:'admin',permissions:Array.isArray(permissions)?permissions.filter(key=>allPermissions.includes(key)):[]};
}
export function validatePermissions(input) {
  if(!Array.isArray(input)||input.some(key=>!allPermissions.includes(key)))throw Object.assign(new Error('权限选项无效'),{status:400});
  const selected=[...new Set(input)];
  for(const key of selected)if(/\.(write|ship|delete)$/.test(key)&&!selected.includes(key.split('.')[0]+'.read'))throw Object.assign(new Error('开放操作权限时，需要同时开放对应查看权限'),{status:400});
  return selected;
}
