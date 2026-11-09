// Q-012B account boundary for Connect Home (C01). ConnectHomeV2 keeps account-bound state in memory (conversation previews,
// joined groups, the Following feed) and applies responses without checking which account asked for them. A session can end
// without a page reload (expiry), and the next sign-in may be a different account while Connect Home is still mounted.
// Keying the component by the signed-in identity remounts it at every account change: the previous account's state is dropped
// at once, and responses still in flight for the old instance are discarded because that instance is gone.
import ConnectHomeV2 from "./ConnectHomeV2.jsx";

export const connectAccountKey = (user) => {
  if (!user) return "guest";
  const id = user.public_username || user.username || (user.id != null ? String(user.id) : "");
  return id ? `u:${id}` : "member";
};

export default function ConnectHomeForAccount(props) {
  return <ConnectHomeV2 key={connectAccountKey(props.user)} {...props} />;
}
