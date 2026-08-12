import { Link } from 'react-router-dom';
import { useBill } from '../../api/guest';
import { EmptyState, ErrorState, ListSkeleton } from '../../components/AsyncStates';
import { formatPaise } from '../../lib/money';
import { useSessionContext } from '../table/SessionLayout';

export default function BillPage() {
  const { sessionId } = useSessionContext();
  const bill = useBill(sessionId);

  if (bill.isPending) return <ListSkeleton rows={3} />;

  if (bill.isError) {
    return <ErrorState message="The bill did not load." onRetry={() => bill.refetch()} />;
  }

  if (bill.data.orders.length === 0) {
    return (
      <EmptyState
        title="Nothing to pay yet"
        description="Your bill builds up as orders are placed."
        action={
          <Link className="btn btn-outline-primary btn-sm" to="..">
            Back to the menu
          </Link>
        }
      />
    );
  }

  const taxPercent = bill.data.orders[0].taxRateBps / 100;

  return (
    <div className="row g-4">
      <div className="col-12 col-lg-8">
        <div className="rc-card p-3">
          <h2 className="h6 mb-3">Everything ordered at this table</h2>

          <table className="table align-middle mb-0">
            <caption className="visually-hidden">Itemised bill</caption>
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col" className="text-center">
                  Qty
                </th>
                <th scope="col" className="text-end">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {bill.data.orders.flatMap((order) =>
                order.items.map((item) => {
                  const modifierDelta = item.modifiers.reduce(
                    (sum, modifier) => sum + modifier.priceDeltaPaise,
                    0,
                  );

                  return (
                    <tr key={item.id}>
                      <td>
                        {item.itemName}
                        {item.modifiers.length > 0 && (
                          <span className="d-block small text-body-secondary">
                            {item.modifiers.map((modifier) => modifier.name).join(', ')}
                          </span>
                        )}
                      </td>
                      <td className="text-center">{item.quantity}</td>
                      <td className="text-end">
                        {formatPaise(item.quantity * (item.unitPricePaise + modifierDelta))}
                      </td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="col-12 col-lg-4">
        <div className="rc-card p-3">
          <h2 className="h6 mb-3">Total</h2>

          <dl className="row mb-0">
            <dt className="col-7 fw-normal">Subtotal</dt>
            <dd className="col-5 text-end">{formatPaise(bill.data.subtotalPaise)}</dd>

            <dt className="col-7 fw-normal">CGST ({(taxPercent / 2).toFixed(2)}%)</dt>
            <dd className="col-5 text-end">{formatPaise(bill.data.cgstPaise)}</dd>

            <dt className="col-7 fw-normal">SGST ({(taxPercent / 2).toFixed(2)}%)</dt>
            <dd className="col-5 text-end">{formatPaise(bill.data.sgstPaise)}</dd>

            <dt className="col-7 border-top pt-2 mt-2">Total</dt>
            <dd className="col-5 text-end border-top pt-2 mt-2">
              <strong>{formatPaise(bill.data.totalPaise)}</strong>
            </dd>
          </dl>

          <Link className="btn btn-outline-primary w-100 mt-3" to="../review">
            Leave a review
          </Link>

          <p className="small text-body-secondary mt-3 mb-0">
            Cancelled and rejected orders are not billed. Pay at the counter or ask a member of
            staff.
          </p>
        </div>
      </div>
    </div>
  );
}
