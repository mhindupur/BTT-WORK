import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../api";
import PaymentAdviceCard from "../components/PaymentAdviceCard";

export default function PublicPayment() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [viewedMsg, setViewedMsg] = useState("");
  const [query, setQuery] = useState("");
  const [queryBusy, setQueryBusy] = useState(false);

  useEffect(() => {
    api
      .get(`/public/payments/${token}`)
      .then((r) => setData(r.data))
      .catch((e) => setErr(e.response?.data?.error || e.message));
  }, [token]);

  useEffect(() => {
    if (!data || data.already_viewed) return;
    api.post(`/public/payments/${token}/viewed`).then((r) => {
      setViewedMsg(r.data.message);
    });
  }, [data, token]);

  async function sendQuery(e) {
    e.preventDefault();
    if (!query.trim() || queryBusy) return;
    setQueryBusy(true);
    try {
      await api.post(`/public/payments/${token}/query`, { message: query });
      setQuery("");
      alert("Query submitted to accounts team.");
    } finally {
      setQueryBusy(false);
    }
  }

  if (err) {
    return (
      <div className="h-[100dvh] overflow-y-auto bg-btt-soft flex items-center justify-center p-6">
        <div className="text-center text-red-700 font-semibold">{err}</div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="h-[100dvh] overflow-y-auto bg-btt-soft flex items-center justify-center p-6 text-slate-500">
        Loading…
      </div>
    );
  }

  return (
    <div className="h-[100dvh] overflow-y-auto overscroll-contain bg-btt-soft py-8 px-4 [-webkit-overflow-scrolling:touch]">
      <PaymentAdviceCard data={data} viewedNote={viewedMsg || "Payment advice viewed and recorded."}>
        <form onSubmit={sendQuery} className="mt-3.5 pt-3.5 border-t border-slate-200 space-y-2">
          <label className="block text-[13px] font-bold text-btt-navy">Raise a query</label>
          <textarea
            className="w-full border border-[#c5d7e8] rounded-[10px] px-3 py-2.5 text-sm"
            rows={3}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Message to accounts team"
          />
          <button
            type="submit"
            disabled={queryBusy}
            className="w-full bg-btt-navy text-white text-sm py-3 px-4 rounded-[10px] font-extrabold disabled:opacity-60"
          >
            Submit query
          </button>
        </form>
      </PaymentAdviceCard>
    </div>
  );
}
